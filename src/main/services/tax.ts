import { all } from '../db/query'
import { listTaxRates } from './settings'
import { billsReceivedTotal, expensesTotal, purchaseTax, salesTax, salesTotal } from './figures'
import { monthRange } from '../../shared/dates'
import type { IncomeSummaryRow, TaxSummary } from '../../shared/types'

/** Output tax (on sales) minus input tax (on supplier bills) for a month, with the records behind each. */
export function taxSummary(month: string): TaxSummary {
  const { from, to } = monthRange(month)
  const inputTax = purchaseTax(from, to)
  const outputTax = salesTax(from, to)
  return {
    month,
    inputTax,
    outputTax,
    payable: outputTax - inputTax,
    bills: all(
      `SELECT b.id, b.invoice_no AS invoiceNo, s.name AS supplierName, b.invoice_date AS invoiceDate,
              b.subtotal, b.tax_amount AS taxAmount, b.total
       FROM bills b JOIN suppliers s ON s.id = b.supplier_id
       WHERE b.is_void = 0 AND b.invoice_date BETWEEN @from AND @to AND b.tax_amount > 0
       ORDER BY b.invoice_date, b.id`,
      { from, to }
    ),
    sales: all(
      `SELECT id, sale_date AS saleDate, total, tax_amount AS taxAmount
       FROM daily_sales WHERE sale_date BETWEEN @from AND @to ORDER BY sale_date`,
      { from, to }
    ),
    rates: listTaxRates()
  }
}

/** Month-by-month gross sales, costs and net profit for a year: the basis for income tax. */
export function incomeSummary(year: number): IncomeSummaryRow[] {
  const rows: IncomeSummaryRow[] = []
  for (let m = 1; m <= 12; m++) {
    const month = `${year}-${String(m).padStart(2, '0')}`
    const { from, to } = monthRange(month)
    const grossSales = salesTotal(from, to)
    const billsReceived = billsReceivedTotal(from, to)
    const expenses = expensesTotal(from, to)
    const netOfTax =
      grossSales - salesTax(from, to) - (billsReceived - purchaseTax(from, to)) - expenses
    rows.push({
      month,
      grossSales,
      billsReceived,
      expenses,
      totalCosts: billsReceived + expenses,
      netProfit: netOfTax
    })
  }
  return rows
}
