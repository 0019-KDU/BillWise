import { all, get, run, scalar, Where } from '../db/query'
import { inTransaction } from '../db/client'
import { conflict, notFound, requireOwner, rule } from '../errors'
import { audit } from './audit'
import { openStoredFile, storePickedFile } from './files'
import { getSupplier } from './suppliers'
import type { SessionUser, Bill } from '../../shared/types'
import type { BillData, BillListData, BillPageData } from '../../shared/schemas'
import type { BillPage, BillToPay } from '../../shared/api'
import { monthRange } from '../../shared/dates'

export const BILL_COLUMNS = `
  id, supplier_id AS supplierId, supplier_name AS supplierName, invoice_no AS invoiceNo,
  invoice_date AS invoiceDate, received_date AS receivedDate, due_date AS dueDate,
  subtotal, tax_amount AS taxAmount, total, paid_amount AS paidAmount, balance,
  computed_status AS status, is_overdue AS isOverdue, is_void AS isVoid, void_reason AS voidReason,
  attachment_path AS attachmentPath, notes, created_at AS createdAt, updated_at AS updatedAt,
  created_by AS createdBy`

export const mapBill = (r: Bill): Bill => ({
  ...r,
  isOverdue: Boolean(r.isOverdue),
  isVoid: Boolean(r.isVoid)
})

export function queryBills(where: Where, orderBy = 'due_date ASC, id ASC'): Bill[] {
  return all<Bill>(
    `SELECT ${BILL_COLUMNS} FROM v_bills ${where} ORDER BY ${orderBy}`,
    where.params
  ).map(mapBill)
}

function billFilters(input: BillListData = {}): Where {
  const f = input ?? {}
  const where = new Where()
    .when(f.supplierId, 'supplier_id = @supplierId', { supplierId: f.supplierId })
    // "Overdue" means any open balance past its due date, including partly paid bills,
    // the same rule the dashboard uses (v_bills.is_overdue). Other statuses match exactly.
    .when(f.status === 'overdue', 'is_overdue = 1')
    .when(f.status && f.status !== 'overdue', 'computed_status = @status', { status: f.status })
    .when(f.dueFrom, 'due_date >= @dueFrom', { dueFrom: f.dueFrom })
    .when(f.dueTo, 'due_date <= @dueTo', { dueTo: f.dueTo })
    .when(f.unpaidOnly, 'is_void = 0 AND balance > 0')
    .when(!f.includeVoid && f.status !== 'void', 'is_void = 0')
  if (f.month) {
    const { from, to } = monthRange(f.month)
    where.add('invoice_date BETWEEN @mFrom AND @mTo', { mFrom: from, mTo: to })
  }
  if (f.search) {
    where.add(`invoice_no LIKE @search ESCAPE '\\'`, {
      search: `%${f.search.replace(/[%_\\]/g, (c) => `\\${c}`)}%`
    })
  }
  return where
}

export function listBills(input: BillListData = {}): Bill[] {
  return queryBills(billFilters(input))
}

/** One page of bills with the count and balance of everything that matches. */
export function pageBills(input: BillPageData): BillPage {
  const { page, pageSize, ...filters } = input
  const where = billFilters(filters)
  const totals = get<{ total: number; totalBalance: number }>(
    `SELECT COUNT(*) AS total,
            COALESCE(SUM(CASE WHEN is_void = 0 THEN balance ELSE 0 END), 0) AS totalBalance
     FROM v_bills ${where}`,
    where.params
  ) ?? { total: 0, totalBalance: 0 }
  const rows = all<Bill>(
    `SELECT ${BILL_COLUMNS} FROM v_bills ${where} ORDER BY due_date ASC, id ASC
     LIMIT @limit OFFSET @offset`,
    { ...where.params, limit: pageSize, offset: (page - 1) * pageSize }
  ).map(mapBill)
  return { rows, total: totals.total, totalBalance: totals.totalBalance }
}

export function getBill(id: number): Bill {
  const row = get<Bill>(`SELECT ${BILL_COLUMNS} FROM v_bills WHERE id = @id`, { id })
  if (!row) throw notFound('Bill')
  return mapBill(row)
}

/** Paid amount from live (not reversed) payments. */
export function paidAmount(billId: number): number {
  return scalar(
    'SELECT COALESCE(SUM(amount), 0) FROM payments WHERE bill_id = @billId AND is_reversed = 0',
    {
      billId
    }
  )
}

/**
 * Keep the stored status column in step with payments. The status shown to users
 * comes from the v_bills view, which also works out Overdue from today's date.
 */
export function refreshBillStatus(billId: number): void {
  const bill = get<{ total: number }>('SELECT total FROM bills WHERE id = @billId', { billId })
  if (!bill) throw notFound('Bill')
  const paid = paidAmount(billId)
  const status = paid >= bill.total ? 'paid' : paid > 0 ? 'partly_paid' : 'unpaid'
  run('UPDATE bills SET status = @status WHERE id = @billId', { status, billId })
}

function assertNoDuplicate(supplierId: number, invoiceNo: string, exceptId?: number): void {
  const dup = get<{ id: number }>(
    `SELECT id FROM bills
     WHERE supplier_id = @supplierId AND invoice_no = @invoiceNo COLLATE NOCASE AND is_void = 0
       AND id <> @exceptId`,
    { supplierId, invoiceNo, exceptId: exceptId ?? 0 }
  )
  if (dup) throw conflict('This supplier already has a bill with this invoice number.', 'invoiceNo')
}

export function saveBill(input: BillData, actor: SessionUser): Bill {
  return inTransaction(() => {
    const supplier = getSupplier(input.supplierId)
    assertNoDuplicate(input.supplierId, input.invoiceNo, input.id)

    const values = {
      supplierId: input.supplierId,
      invoiceNo: input.invoiceNo,
      invoiceDate: input.invoiceDate,
      receivedDate: input.receivedDate,
      dueDate: input.dueDate,
      subtotal: input.subtotal,
      taxAmount: input.taxAmount,
      total: input.total,
      notes: input.notes
    }

    if (input.id) {
      requireOwner(actor, 'Only the owner can edit a saved bill.')
      const before = getBill(input.id)
      if (before.isVoid) throw rule('A void bill cannot be edited.')
      if (input.total < before.paidAmount) {
        throw rule(
          'The total cannot be less than what has already been paid on this bill.',
          'total'
        )
      }
      let attachmentPath = before.attachmentPath
      if (input.removeAttachment) attachmentPath = null
      if (input.attachmentToken) attachmentPath = storePickedFile(input.attachmentToken, 'bills')
      run(
        `UPDATE bills SET supplier_id = @supplierId, invoice_no = @invoiceNo, invoice_date = @invoiceDate,
           received_date = @receivedDate, due_date = @dueDate, subtotal = @subtotal, tax_amount = @taxAmount,
           total = @total, notes = @notes, attachment_path = @attachmentPath
         WHERE id = @id`,
        { ...values, attachmentPath, id: input.id }
      )
      refreshBillStatus(input.id)
      const after = getBill(input.id)
      audit(actor.id, 'update', 'bills', input.id, before, after)
      return after
    }

    if (!supplier.isActive)
      throw rule('This supplier is deactivated. Reactivate it first.', 'supplierId')
    const attachmentPath = input.attachmentToken
      ? storePickedFile(input.attachmentToken, 'bills')
      : null
    const { lastId } = run(
      `INSERT INTO bills (supplier_id, invoice_no, invoice_date, received_date, due_date, subtotal,
         tax_amount, total, notes, attachment_path, created_by)
       VALUES (@supplierId, @invoiceNo, @invoiceDate, @receivedDate, @dueDate, @subtotal,
         @taxAmount, @total, @notes, @attachmentPath, @userId)`,
      { ...values, attachmentPath, userId: actor.id }
    )
    const created = getBill(lastId)
    audit(actor.id, 'create', 'bills', lastId, null, created)
    return created
  })
}

/** Bills are never deleted. Voiding keeps the record and its payment history but drops it from what is owed. */
export function voidBill(id: number, reason: string, userId: number): Bill {
  return inTransaction(() => {
    const before = getBill(id)
    if (before.isVoid) throw rule('This bill is already void.')
    run(
      `UPDATE bills SET is_void = 1, void_reason = @reason, voided_at = @now, voided_by = @userId WHERE id = @id`,
      { id, reason, userId, now: new Date().toISOString() }
    )
    const after = getBill(id)
    audit(userId, 'void', 'bills', id, before, after)
    return after
  })
}

/** Unpaid bills by due date with a running total, so the owner can plan cash. */
export function nextBillsToPay(): BillToPay[] {
  const bills = queryBills(new Where().add('is_void = 0 AND balance > 0'))
  let running = 0
  return bills.map((b) => {
    running += b.balance
    return { ...b, runningTotal: running }
  })
}

export async function openBillAttachment(id: number): Promise<void> {
  await openStoredFile(getBill(id).attachmentPath)
}
