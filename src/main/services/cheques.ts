import { all, get, run, scalar, Where } from '../db/query'
import { inTransaction } from '../db/client'
import { notFound, rule } from '../errors'
import { audit } from './audit'
import { assertChequeNumberFree, reversePaymentInTx } from './payments'
import { getSupplier } from './suppliers'
import { CHEQUE_STATUS_LABELS, CHEQUE_TRANSITIONS } from '../../shared/constants'
import type { Cheque } from '../../shared/types'
import type { ChequeData, ChequeListInput, ChequeStatusData } from '../../shared/schemas'

export const CHEQUE_SELECT = `
SELECT c.id, c.direction, c.party_name AS partyName, c.supplier_id AS supplierId, c.cheque_no AS chequeNo,
       c.bank, c.branch, c.cheque_date AS chequeDate, c.amount, c.status,
       c.received_date AS receivedDate, c.deposited_date AS depositedDate, c.cleared_date AS clearedDate,
       c.bounced_date AS bouncedDate, c.cancelled_date AS cancelledDate, c.bounce_reason AS bounceReason,
       c.notes, c.created_at AS createdAt, c.updated_at AS updatedAt, c.created_by AS createdBy,
       p.id AS paymentId, p.bill_id AS billId, b.invoice_no AS invoiceNo
FROM cheques c
LEFT JOIN payments p ON p.cheque_id = c.id
LEFT JOIN bills b ON b.id = p.bill_id`

export function queryCheques(where: Where, orderBy = 'c.cheque_date ASC, c.id ASC'): Cheque[] {
  return all<Cheque>(`${CHEQUE_SELECT} ${where} ORDER BY ${orderBy}`, where.params)
}

export function listCheques(input: ChequeListInput = {}): Cheque[] {
  const f = input ?? {}
  const where = new Where()
    .when(f.direction, 'c.direction = @direction', { direction: f.direction })
    .when(f.status, 'c.status = @status', { status: f.status })
    .when(f.from, 'c.cheque_date >= @from', { from: f.from })
    .when(f.to, 'c.cheque_date <= @to', { to: f.to })
    .when(f.supplierId, 'c.supplier_id = @supplierId', { supplierId: f.supplierId })
  return queryCheques(where, 'c.cheque_date DESC, c.id DESC')
}

export function getCheque(id: number): Cheque {
  const row = get<Cheque>(`${CHEQUE_SELECT} WHERE c.id = @id`, { id })
  if (!row) throw notFound('Cheque')
  return row
}

/** Enter or edit a cheque by hand. Only pending cheques can be edited. */
export function saveCheque(input: ChequeData, userId: number): Cheque {
  return inTransaction(() => {
    if (input.supplierId) getSupplier(input.supplierId)
    assertChequeNumberFree(input.direction, input.bank, input.chequeNo, input.id ?? 0)
    const values = {
      direction: input.direction,
      partyName: input.partyName,
      supplierId: input.direction === 'issued' ? (input.supplierId ?? null) : null,
      chequeNo: input.chequeNo,
      bank: input.bank,
      branch: input.branch,
      chequeDate: input.chequeDate,
      amount: input.amount,
      receivedDate: input.direction === 'received' ? (input.receivedDate ?? null) : null,
      notes: input.notes
    }
    if (input.id) {
      const before = getCheque(input.id)
      if (before.status !== 'pending') throw rule('Only a pending cheque can be edited.')
      if (before.direction !== input.direction)
        throw rule('A cheque cannot change between received and issued.')
      if (before.paymentId && before.amount !== input.amount) {
        throw rule(
          'This cheque is linked to a bill payment, so its amount cannot change.',
          'amount'
        )
      }
      run(
        `UPDATE cheques SET party_name = @partyName, supplier_id = @supplierId, cheque_no = @chequeNo,
           bank = @bank, branch = @branch, cheque_date = @chequeDate, amount = @amount,
           received_date = @receivedDate, notes = @notes
         WHERE id = @id`,
        { ...values, id: input.id }
      )
      const after = getCheque(input.id)
      audit(userId, 'update', 'cheques', input.id, before, after)
      return after
    }
    const { lastId } = run(
      `INSERT INTO cheques (direction, party_name, supplier_id, cheque_no, bank, branch, cheque_date, amount,
         received_date, notes, created_by)
       VALUES (@direction, @partyName, @supplierId, @chequeNo, @bank, @branch, @chequeDate, @amount,
         @receivedDate, @notes, @userId)`,
      { ...values, userId }
    )
    const created = getCheque(lastId)
    audit(userId, 'create', 'cheques', lastId, null, created)
    return created
  })
}

const DATE_COLUMN: Record<string, string> = {
  deposited: 'deposited_date',
  cleared: 'cleared_date',
  bounced: 'bounced_date',
  cancelled: 'cancelled_date'
}

/**
 * Move a cheque along its status flow. When an issued cheque bounces or is
 * cancelled, its payment is reversed and the bill is reopened, in the same transaction.
 */
export function setChequeStatus(input: ChequeStatusData, userId: number): Cheque {
  return inTransaction(() => {
    const before = getCheque(input.id)
    const allowed = CHEQUE_TRANSITIONS[before.direction][before.status]
    if (!allowed.includes(input.status)) {
      throw rule(
        `A ${before.direction} cheque cannot go from ${CHEQUE_STATUS_LABELS[before.status]} to ${CHEQUE_STATUS_LABELS[input.status]}.`,
        'status'
      )
    }
    const column = DATE_COLUMN[input.status]
    run(
      `UPDATE cheques SET status = @status, ${column} = @date,
         bounce_reason = CASE WHEN @status = 'bounced' THEN @reason ELSE bounce_reason END
       WHERE id = @id`,
      { id: input.id, status: input.status, date: input.date, reason: input.reason ?? null }
    )

    if (
      before.direction === 'issued' &&
      before.paymentId &&
      (input.status === 'bounced' || input.status === 'cancelled')
    ) {
      const payment = get<{ isReversed: number }>(
        'SELECT is_reversed AS isReversed FROM payments WHERE id = @id',
        {
          id: before.paymentId
        }
      )
      if (payment && !payment.isReversed) {
        const why =
          input.status === 'bounced'
            ? `Cheque ${before.chequeNo} bounced: ${input.reason ?? ''}`.trim()
            : `Cheque ${before.chequeNo} cancelled`
        reversePaymentInTx(before.paymentId, why, userId, { cancelPendingCheque: false })
      }
    }

    const after = getCheque(input.id)
    audit(
      userId,
      'status',
      'cheques',
      input.id,
      { status: before.status },
      {
        status: after.status,
        date: input.date,
        reason: input.reason ?? undefined
      }
    )
    return after
  })
}

/** Money still tied up in cheques that have not cleared. */
export function pendingChequeTotals(): { received: number; issued: number } {
  return {
    received: scalar(
      `SELECT COALESCE(SUM(amount), 0) FROM cheques WHERE direction = 'received' AND status IN ('pending', 'deposited')`
    ),
    issued: scalar(
      `SELECT COALESCE(SUM(amount), 0) FROM cheques WHERE direction = 'issued' AND status = 'pending'`
    )
  }
}
