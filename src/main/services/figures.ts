import { all, scalar } from '../db/query'
import { expenseCategoryTotals } from './expenses'
import type { ProfitAndLoss } from '../../shared/types'

/**
 * Period totals. Reports always calculate from the raw records, never from stored totals.
 * Purchases are bills by invoice date (accrual); void bills are excluded.
 */

export const salesTotal = (from: string, to: string): number =>
  scalar('SELECT COALESCE(SUM(total), 0) FROM daily_sales WHERE sale_date BETWEEN @from AND @to', {
    from,
    to
  })

export const salesTax = (from: string, to: string): number =>
  scalar(
    'SELECT COALESCE(SUM(tax_amount), 0) FROM daily_sales WHERE sale_date BETWEEN @from AND @to',
    {
      from,
      to
    }
  )

export const expensesTotal = (from: string, to: string): number =>
  scalar('SELECT COALESCE(SUM(amount), 0) FROM expenses WHERE expense_date BETWEEN @from AND @to', {
    from,
    to
  })

export const billsReceivedTotal = (from: string, to: string): number =>
  scalar(
    'SELECT COALESCE(SUM(total), 0) FROM bills WHERE is_void = 0 AND invoice_date BETWEEN @from AND @to',
    { from, to }
  )

export const purchaseTax = (from: string, to: string): number =>
  scalar(
    'SELECT COALESCE(SUM(tax_amount), 0) FROM bills WHERE is_void = 0 AND invoice_date BETWEEN @from AND @to',
    { from, to }
  )

export const billsPaidTotal = (from: string, to: string): number =>
  scalar(
    'SELECT COALESCE(SUM(amount), 0) FROM payments WHERE is_reversed = 0 AND payment_date BETWEEN @from AND @to',
    { from, to }
  )

/**
 * Profit and loss for any range. Tax is taken out of both sides so the profit
 * is not inflated by sales tax collected for the government.
 */
export function profitAndLoss(from: string, to: string): ProfitAndLoss {
  const sales = salesTotal(from, to)
  const sTax = salesTax(from, to)
  const purchases = billsReceivedTotal(from, to)
  const pTax = purchaseTax(from, to)
  const expenses = expensesTotal(from, to)
  const netSales = sales - sTax
  const netPurchases = purchases - pTax
  const totalCosts = netPurchases + expenses
  return {
    from,
    to,
    sales,
    salesTax: sTax,
    netSales,
    purchases,
    purchaseTax: pTax,
    netPurchases,
    expenses,
    expensesByCategory: expenseCategoryTotals({ from, to }),
    totalCosts,
    netProfit: netSales - totalCosts
  }
}

/** Daily sales totals for a range, with missing days filled as zero. */
export function dailySalesSeries(
  from: string,
  to: string,
  days: string[]
): Array<{ date: string; total: number }> {
  const rows = all<{ date: string; total: number }>(
    'SELECT sale_date AS date, total FROM daily_sales WHERE sale_date BETWEEN @from AND @to',
    { from, to }
  )
  const byDate = new Map(rows.map((r) => [r.date, r.total]))
  return days.map((date) => ({ date, total: byDate.get(date) ?? 0 }))
}
