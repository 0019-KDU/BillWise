import { z } from 'zod'
import { action, route, type RouteMap } from '../router'
import * as suppliers from '../../services/suppliers'
import * as bills from '../../services/bills'
import * as payments from '../../services/payments'
import * as cheques from '../../services/cheques'
import * as sales from '../../services/sales'
import * as expenses from '../../services/expenses'
import * as tax from '../../services/tax'
import { dashboardData } from '../../services/dashboard'
import * as S from '../../../shared/schemas'
import type {
  BillsApi,
  ChequesApi,
  DashboardApi,
  ExpensesApi,
  PaymentsApi,
  SalesApi,
  SuppliersApi,
  TaxApi
} from '../../../shared/api'

/**
 * Access: Owner can do everything. Staff can view and add bills, sales and
 * expenses only (no deletes, no unlocking, no settings, no payments or cheques).
 */

export const suppliersRoutes: RouteMap<SuppliersApi> = {
  list: route('user', S.supplierListInput, (input) => suppliers.listSuppliers(input)),
  get: route('user', S.idInput, (input) => suppliers.getSupplier(input.id)),
  save: route('owner', S.supplierInput, (input, ctx) => suppliers.saveSupplier(input, ctx.user.id)),
  setActive: route('owner', S.supplierActiveInput, (input, ctx) =>
    suppliers.setSupplierActive(input.id, input.isActive, ctx.user.id)
  )
}

export const billsRoutes: RouteMap<BillsApi> = {
  list: route('user', S.billListInput, (input) => bills.listBills(input)),
  page: route('user', S.billPageInput, (input) => bills.pageBills(input)),
  get: route('user', S.idInput, (input) => bills.getBill(input.id)),
  save: route('user', S.billInput, (input, ctx) => bills.saveBill(input, ctx.user)),
  void: route('owner', S.billVoidInput, (input, ctx) =>
    bills.voidBill(input.id, input.reason, ctx.user.id)
  ),
  nextToPay: action('user', () => bills.nextBillsToPay()),
  openAttachment: route('user', S.idInput, (input) => bills.openBillAttachment(input.id))
}

export const paymentsRoutes: RouteMap<PaymentsApi> = {
  list: route('user', S.paymentListInput, (input) => payments.listPayments(input)),
  create: route('owner', S.paymentInput, (input, ctx) =>
    payments.createPayment(input, ctx.user.id)
  ),
  reverse: route('owner', S.paymentReverseInput, (input, ctx) =>
    payments.reversePayment(input.id, input.reason, ctx.user.id)
  )
}

export const chequesRoutes: RouteMap<ChequesApi> = {
  list: route('user', S.chequeListInput, (input) => cheques.listCheques(input)),
  get: route('user', S.idInput, (input) => cheques.getCheque(input.id)),
  save: route('owner', S.chequeInput, (input, ctx) => cheques.saveCheque(input, ctx.user.id)),
  setStatus: route('owner', S.chequeStatusInput, (input, ctx) =>
    cheques.setChequeStatus(input, ctx.user.id)
  ),
  pendingTotals: action('user', () => cheques.pendingChequeTotals())
}

export const salesRoutes: RouteMap<SalesApi> = {
  day: route('user', S.dateInput, (input) => sales.dayView(input.date)),
  save: route('user', S.dailySaleInput, (input, ctx) => sales.saveDailySale(input, ctx.user)),
  lock: route('user', S.dateInput, (input, ctx) => sales.lockDay(input.date, ctx.user.id)),
  unlock: route('owner', S.dateInput, (input, ctx) => sales.unlockDay(input.date, ctx.user.id)),
  list: route('user', S.monthInput, (input) => sales.listSales(input.month))
}

export const expensesRoutes: RouteMap<ExpensesApi> = {
  list: route('user', S.expenseListInput, (input) => expenses.listExpenses(input)),
  save: route('user', S.expenseInput, (input, ctx) => expenses.saveExpense(input, ctx.user)),
  delete: route('owner', S.idInput, (input, ctx) => expenses.deleteExpense(input.id, ctx.user)),
  categoryTotals: route('user', S.expenseListInput, (input) =>
    expenses.expenseCategoryTotals(input)
  ),
  openReceipt: route('user', S.idInput, (input) => expenses.openExpenseReceipt(input.id))
}

export const taxRoutes: RouteMap<TaxApi> = {
  summary: route('owner', S.monthInput, (input) => tax.taxSummary(input.month)),
  income: route('owner', z.object({ year: z.number().int().min(2000).max(2100) }), (input) =>
    tax.incomeSummary(input.year)
  )
}

export const dashboardRoutes: RouteMap<DashboardApi> = {
  get: action('user', () => dashboardData())
}
