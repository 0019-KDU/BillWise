import { all, Where } from '../db/query'
import { BILL_COLUMNS, mapBill, queryBills } from './bills'
import { queryCheques } from './cheques'
import { listExpenses, expenseCategoryTotals } from './expenses'
import { mapPayment, PAYMENT_SELECT } from './payments'
import { listSales } from './sales'
import { getSettings, logoDataUrl } from './settings'
import { getSupplier } from './suppliers'
import { billsPaidTotal, profitAndLoss, purchaseTax, salesTax } from './figures'
import { monthRange } from '../../shared/dates'
import type {
  Bill,
  Cheque,
  MonthlyReport,
  Payment,
  SupplierStatement,
  SupplierStatementLine
} from '../../shared/types'

/** Every figure for one month, in the order the monthly PDF prints them. */
export function monthlyReport(month: string): MonthlyReport {
  const { from, to } = monthRange(month)
  const settings = getSettings()
  const pl = profitAndLoss(from, to)
  const inputTax = purchaseTax(from, to)
  const outputTax = salesTax(from, to)

  const payments = all<Payment>(
    `${PAYMENT_SELECT} WHERE p.is_reversed = 0 AND p.payment_date BETWEEN @from AND @to
     ORDER BY p.payment_date, p.id`,
    { from, to }
  ).map(mapPayment)

  const chequeWhere = (direction: string): Where =>
    new Where().add(
      `c.direction = @direction AND (c.cheque_date BETWEEN @from AND @to OR c.received_date BETWEEN @from AND @to)`,
      { direction, from, to }
    )

  const unpaidAtMonthEnd = all<Bill & { balanceAtMonthEnd: number }>(
    `SELECT * FROM (
       SELECT ${BILL_COLUMNS},
         total - COALESCE((SELECT SUM(p.amount) FROM payments p
                           WHERE p.bill_id = v_bills.id AND p.is_reversed = 0 AND p.payment_date <= @to), 0)
           AS balanceAtMonthEnd
       FROM v_bills
       WHERE is_void = 0 AND invoice_date <= @to
     ) WHERE balanceAtMonthEnd > 0
     ORDER BY dueDate, id`,
    { to }
  ).map((b) => ({ ...mapBill(b), balanceAtMonthEnd: b.balanceAtMonthEnd }))

  return {
    month,
    from,
    to,
    generatedAt: new Date().toISOString(),
    shop: {
      shopName: settings.shopName,
      shopAddress: settings.shopAddress,
      shopPhone: settings.shopPhone,
      shopTaxRegNo: settings.shopTaxRegNo,
      logoDataUrl: logoDataUrl()
    },
    summary: {
      totalSales: pl.sales,
      totalExpenses: pl.expenses,
      billsReceived: pl.purchases,
      billsPaid: billsPaidTotal(from, to),
      taxPayable: outputTax - inputTax,
      netProfit: pl.netProfit
    },
    dailySales: listSales(month),
    expenses: listExpenses({ from, to }).reverse(),
    expensesByCategory: expenseCategoryTotals({ from, to }),
    billsReceived: queryBills(
      new Where().add('is_void = 0 AND invoice_date BETWEEN @from AND @to', { from, to }),
      'invoice_date ASC, id ASC'
    ),
    payments,
    chequesReceived: queryCheques(chequeWhere('received')),
    chequesIssued: queryCheques(chequeWhere('issued')),
    unpaidAtMonthEnd,
    tax: { inputTax, outputTax, payable: outputTax - inputTax }
  }
}

/** All bills and payments for one supplier in a date range, with a running balance owed. */
export function supplierStatement(supplierId: number, from: string, to: string): SupplierStatement {
  const supplier = getSupplier(supplierId)
  const params = { supplierId, from, to }
  const opening = all<{ v: number }>(
    `SELECT
       COALESCE((SELECT SUM(total) FROM bills WHERE supplier_id = @supplierId AND is_void = 0
                 AND invoice_date < @from), 0)
     - COALESCE((SELECT SUM(p.amount) FROM payments p JOIN bills b ON b.id = p.bill_id
                 WHERE b.supplier_id = @supplierId AND b.is_void = 0 AND p.is_reversed = 0
                 AND p.payment_date < @from), 0) AS v`,
    params
  )[0].v

  const rows = all<{
    date: string
    kind: 'bill' | 'payment'
    reference: string
    description: string
    amount: number
  }>(
    `SELECT invoice_date AS date, 'bill' AS kind, invoice_no AS reference,
            'Bill, due ' || due_date AS description, total AS amount, 0 AS sortKey, id
     FROM bills WHERE supplier_id = @supplierId AND is_void = 0 AND invoice_date BETWEEN @from AND @to
     UNION ALL
     SELECT p.payment_date, 'payment', b.invoice_no,
            'Payment (' || REPLACE(p.method, '_', ' ') || COALESCE(', ' || p.reference_no, '') || ')',
            p.amount, 1, p.id
     FROM payments p JOIN bills b ON b.id = p.bill_id
     WHERE b.supplier_id = @supplierId AND b.is_void = 0 AND p.is_reversed = 0
       AND p.payment_date BETWEEN @from AND @to
     ORDER BY date, sortKey, id`,
    params
  )

  let balance = opening
  const lines: SupplierStatementLine[] = rows.map((r) => {
    const debit = r.kind === 'bill' ? r.amount : 0
    const credit = r.kind === 'payment' ? r.amount : 0
    balance += debit - credit
    return {
      date: r.date,
      kind: r.kind,
      reference: r.reference,
      description: r.description,
      debit,
      credit,
      balance
    }
  })

  return { supplier, from, to, openingBalance: opening, lines, closingBalance: balance }
}

export function outstandingBills(): Bill[] {
  return queryBills(new Where().add('is_void = 0 AND balance > 0'))
}

export function chequeRegister(from: string, to: string): Cheque[] {
  return queryCheques(new Where().add('c.cheque_date BETWEEN @from AND @to', { from, to }))
}
