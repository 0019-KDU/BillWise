import { all, get, run, Where } from '../db/query'
import { inTransaction } from '../db/client'
import { conflict, notFound, rule } from '../errors'
import { audit } from './audit'
import { getBill, refreshBillStatus } from './bills'
import { formatMoney } from '../../shared/money'
import { todayIso } from '../../shared/dates'
import type { Payment } from '../../shared/types'
import type { PaymentData, PaymentListInput } from '../../shared/schemas'

export const PAYMENT_SELECT = `
SELECT p.id, p.bill_id AS billId, b.invoice_no AS invoiceNo, b.supplier_id AS supplierId,
       s.name AS supplierName, p.payment_date AS paymentDate, p.amount, p.method,
       p.reference_no AS referenceNo, p.cheque_id AS chequeId, c.cheque_no AS chequeNo,
       c.bank AS chequeBank, c.status AS chequeStatus, p.notes, p.is_reversed AS isReversed,
       p.reversed_at AS reversedAt, p.reverse_reason AS reverseReason,
       p.created_at AS createdAt, p.updated_at AS updatedAt, p.created_by AS createdBy
FROM payments p
JOIN bills b ON b.id = p.bill_id
JOIN suppliers s ON s.id = b.supplier_id
LEFT JOIN cheques c ON c.id = p.cheque_id`

export const mapPayment = (r: Payment): Payment => ({ ...r, isReversed: Boolean(r.isReversed) })

export function listPayments(input: PaymentListInput = {}): Payment[] {
  const f = input ?? {}
  const where = new Where()
    .when(f.from, 'p.payment_date >= @from', { from: f.from })
    .when(f.to, 'p.payment_date <= @to', { to: f.to })
    .when(f.supplierId, 'b.supplier_id = @supplierId', { supplierId: f.supplierId })
    .when(f.billId, 'p.bill_id = @billId', { billId: f.billId })
    .when(f.method, 'p.method = @method', { method: f.method })
    .when(!f.includeReversed, 'p.is_reversed = 0')
  return all<Payment>(
    `${PAYMENT_SELECT} ${where} ORDER BY p.payment_date DESC, p.id DESC`,
    where.params
  ).map(mapPayment)
}

export function getPayment(id: number): Payment {
  const row = get<Payment>(`${PAYMENT_SELECT} WHERE p.id = @id`, { id })
  if (!row) throw notFound('Payment')
  return mapPayment(row)
}

export function assertChequeNumberFree(
  direction: 'received' | 'issued',
  bank: string,
  chequeNo: string,
  exceptId = 0
): void {
  const dup = get<{ id: number }>(
    `SELECT id FROM cheques WHERE direction = @direction AND bank = @bank COLLATE NOCASE
       AND cheque_no = @chequeNo AND id <> @exceptId`,
    { direction, bank, chequeNo, exceptId }
  )
  if (dup) throw conflict('A cheque with this number already exists for this bank.', 'chequeNo')
}

/**
 * Record a payment against one bill. The payment, its cheque (when paying by cheque)
 * and the bill's status are saved in one transaction: if any part fails, nothing is saved.
 */
export function createPayment(input: PaymentData, userId: number): Payment {
  return inTransaction(() => {
    const bill = getBill(input.billId)
    if (bill.isVoid) throw rule('This bill is void and cannot be paid.')
    if (bill.balance <= 0) throw rule('This bill is already fully paid.')
    if (input.paymentDate < bill.invoiceDate) {
      throw rule('The payment date cannot be before the invoice date.', 'paymentDate')
    }
    if (input.amount > bill.balance) {
      throw rule(
        `The payment is more than the balance left to pay (${formatMoney(bill.balance)}).`,
        'amount'
      )
    }

    let chequeId: number | null = null
    if (input.method === 'cheque' && input.cheque) {
      assertChequeNumberFree('issued', input.cheque.bank, input.cheque.chequeNo)
      const cheque = run(
        `INSERT INTO cheques (direction, party_name, supplier_id, cheque_no, bank, branch, cheque_date,
           amount, status, notes, created_by)
         VALUES ('issued', @partyName, @supplierId, @chequeNo, @bank, @branch, @chequeDate,
           @amount, 'pending', @notes, @userId)`,
        {
          partyName: bill.supplierName,
          supplierId: bill.supplierId,
          chequeNo: input.cheque.chequeNo,
          bank: input.cheque.bank,
          branch: input.cheque.branch ?? null,
          chequeDate: input.cheque.chequeDate,
          amount: input.amount,
          notes: `Payment for invoice ${bill.invoiceNo}`,
          userId
        }
      )
      chequeId = cheque.lastId
      audit(userId, 'create', 'cheques', chequeId, null, { ...input.cheque, amount: input.amount })
    }

    const { lastId } = run(
      `INSERT INTO payments (bill_id, payment_date, amount, method, reference_no, cheque_id, notes, created_by)
       VALUES (@billId, @paymentDate, @amount, @method, @referenceNo, @chequeId, @notes, @userId)`,
      {
        billId: input.billId,
        paymentDate: input.paymentDate,
        amount: input.amount,
        method: input.method,
        referenceNo: input.referenceNo ?? (input.cheque ? input.cheque.chequeNo : null),
        chequeId,
        notes: input.notes,
        userId
      }
    )
    refreshBillStatus(input.billId)
    const created = getPayment(lastId)
    audit(userId, 'create', 'payments', lastId, null, created)
    return created
  })
}

/**
 * Reverse a payment: it stays in history, marked reversed, and the bill's balance goes back up.
 * A pending cheque linked to it is cancelled. Must run inside a transaction.
 */
export function reversePaymentInTx(
  id: number,
  reason: string,
  userId: number,
  options: { cancelPendingCheque: boolean } = { cancelPendingCheque: true }
): Payment {
  const before = getPayment(id)
  if (before.isReversed) throw rule('This payment has already been reversed.')
  run(
    `UPDATE payments SET is_reversed = 1, reversed_at = @now, reversed_by = @userId, reverse_reason = @reason
     WHERE id = @id`,
    { id, userId, reason, now: new Date().toISOString() }
  )
  if (options.cancelPendingCheque && before.chequeId && before.chequeStatus === 'pending') {
    run(`UPDATE cheques SET status = 'cancelled', cancelled_date = @today WHERE id = @chequeId`, {
      chequeId: before.chequeId,
      today: todayIso()
    })
    audit(
      userId,
      'status',
      'cheques',
      before.chequeId,
      { status: 'pending' },
      { status: 'cancelled', reason }
    )
  }
  refreshBillStatus(before.billId)
  const after = getPayment(id)
  audit(userId, 'reverse', 'payments', id, before, after)
  return after
}

export function reversePayment(id: number, reason: string, userId: number): Payment {
  return inTransaction(() => reversePaymentInTx(id, reason, userId))
}
