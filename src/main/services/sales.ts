import { all, get, run, scalar } from '../db/query'
import { inTransaction } from '../db/client'
import { forbidden, notFound, rule } from '../errors'
import { audit } from './audit'
import { getSettings, taxRateOn } from './settings'
import { listExpenses } from './expenses'
import { monthRange, todayIso } from '../../shared/dates'
import { taxFromAmount } from '../../shared/money'
import type { DailySale, DayView, SessionUser } from '../../shared/types'
import type { DailySaleData } from '../../shared/schemas'

const SALE_COLUMNS = `
  id, sale_date AS saleDate, cash, card, bank_transfer AS bankTransfer, cheque, credit, total,
  tax_amount AS taxAmount, bill_count AS billCount, notes, is_locked AS isLocked, locked_at AS lockedAt,
  created_at AS createdAt, updated_at AS updatedAt, created_by AS createdBy`

const mapSale = (r: DailySale): DailySale => ({ ...r, isLocked: Boolean(r.isLocked) })

export function findSale(date: string): DailySale | null {
  const row = get<DailySale>(`SELECT ${SALE_COLUMNS} FROM daily_sales WHERE sale_date = @date`, {
    date
  })
  return row ? mapSale(row) : null
}

export function isDayLocked(date: string): boolean {
  return (
    scalar('SELECT COALESCE(MAX(is_locked), 0) FROM daily_sales WHERE sale_date = @date', {
      date
    }) === 1
  )
}

/** Staff cannot change sales or expenses on a locked day. The owner can. */
export function assertDayEditable(date: string, actor: SessionUser): void {
  if (actor.role !== 'owner' && isDayLocked(date)) {
    throw forbidden('This day is locked. Ask the owner to unlock it.')
  }
}

export function listSales(month: string): DailySale[] {
  const { from, to } = monthRange(month)
  return all<DailySale>(
    `SELECT ${SALE_COLUMNS} FROM daily_sales WHERE sale_date BETWEEN @from AND @to ORDER BY sale_date`,
    { from, to }
  ).map(mapSale)
}

/** Everything the end-of-day screen needs: the day's entry, its expenses and the net. */
export function dayView(date: string): DayView {
  const sale = findSale(date)
  const expenses = listExpenses({ from: date, to: date })
  const expenseTotal = expenses.reduce((sum, e) => sum + e.amount, 0)
  return {
    date,
    sale,
    expenses,
    expenseTotal,
    net: (sale?.total ?? 0) - expenseTotal,
    taxRatePercent: taxRateOn(date)?.ratePercent ?? null
  }
}

/** One entry per day: saving a day that already has an entry updates it. */
export function saveDailySale(input: DailySaleData, actor: SessionUser): DailySale {
  if (input.saleDate > todayIso())
    throw rule('Sales cannot be entered for a future date.', 'saleDate')
  return inTransaction(() => {
    const existing = findSale(input.saleDate)
    if (existing?.isLocked && actor.role !== 'owner') {
      throw forbidden('This day is locked. Ask the owner to unlock it.')
    }
    const total = input.cash + input.card + input.bankTransfer + input.cheque + input.credit
    let taxAmount = input.taxAmount
    if (taxAmount === null || taxAmount === undefined) {
      const rate = taxRateOn(input.saleDate)
      taxAmount = rate ? taxFromAmount(total, rate.ratePercent, getSettings().salesTaxInclusive) : 0
    }
    if (taxAmount > total) throw rule('Sales tax cannot be more than total sales.', 'taxAmount')

    const values = {
      saleDate: input.saleDate,
      cash: input.cash,
      card: input.card,
      bankTransfer: input.bankTransfer,
      cheque: input.cheque,
      credit: input.credit,
      total,
      taxAmount,
      billCount: input.billCount ?? null,
      notes: input.notes
    }
    let id: number
    if (existing) {
      run(
        `UPDATE daily_sales SET cash = @cash, card = @card, bank_transfer = @bankTransfer, cheque = @cheque,
           credit = @credit, total = @total, tax_amount = @taxAmount, bill_count = @billCount, notes = @notes
         WHERE id = @id`,
        { ...values, id: existing.id }
      )
      id = existing.id
    } else {
      id = run(
        `INSERT INTO daily_sales (sale_date, cash, card, bank_transfer, cheque, credit, total, tax_amount,
           bill_count, notes, created_by)
         VALUES (@saleDate, @cash, @card, @bankTransfer, @cheque, @credit, @total, @taxAmount,
           @billCount, @notes, @userId)`,
        { ...values, userId: actor.id }
      ).lastId
    }
    if (input.lock && !(existing?.isLocked ?? false)) {
      run(
        'UPDATE daily_sales SET is_locked = 1, locked_at = @now, locked_by = @userId WHERE id = @id',
        {
          id,
          now: new Date().toISOString(),
          userId: actor.id
        }
      )
    }
    const after = findSale(input.saleDate)!
    audit(actor.id, existing ? 'update' : 'create', 'daily_sales', id, existing, after)
    if (input.lock && !existing?.isLocked) audit(actor.id, 'lock', 'daily_sales', id)
    return after
  })
}

export function lockDay(date: string, userId: number): DailySale {
  return inTransaction(() => {
    const sale = findSale(date)
    if (!sale) throw notFound('Sales entry for this day')
    if (sale.isLocked) return sale
    run(
      'UPDATE daily_sales SET is_locked = 1, locked_at = @now, locked_by = @userId WHERE id = @id',
      {
        id: sale.id,
        now: new Date().toISOString(),
        userId
      }
    )
    audit(userId, 'lock', 'daily_sales', sale.id)
    return findSale(date)!
  })
}

export function unlockDay(date: string, userId: number): DailySale {
  return inTransaction(() => {
    const sale = findSale(date)
    if (!sale) throw notFound('Sales entry for this day')
    if (!sale.isLocked) return sale
    run('UPDATE daily_sales SET is_locked = 0, locked_at = NULL, locked_by = NULL WHERE id = @id', {
      id: sale.id
    })
    audit(userId, 'unlock', 'daily_sales', sale.id)
    return findSale(date)!
  })
}
