import { all, get, run, Where } from '../db/query'
import { inTransaction } from '../db/client'
import { notFound } from '../errors'
import { audit } from './audit'
import { openStoredFile, storePickedFile } from './files'
import { assertCategoryUsable, assertPaymentMethodAllowed } from './settings'
import { assertDayEditable } from './sales'
import type { CategoryTotal, Expense, SessionUser } from '../../shared/types'
import type { ExpenseData, ExpenseListInput } from '../../shared/schemas'

const SELECT = `
SELECT e.id, e.expense_date AS expenseDate, e.category_id AS categoryId, c.name AS categoryName,
       e.amount, e.method, e.description, e.receipt_path AS receiptPath,
       e.created_at AS createdAt, e.updated_at AS updatedAt, e.created_by AS createdBy
FROM expenses e JOIN expense_categories c ON c.id = e.category_id`

function filters(input: ExpenseListInput = {}): Where {
  const f = input ?? {}
  return new Where()
    .when(f.from, 'e.expense_date >= @from', { from: f.from })
    .when(f.to, 'e.expense_date <= @to', { to: f.to })
    .when(f.categoryId, 'e.category_id = @categoryId', { categoryId: f.categoryId })
}

export function listExpenses(input: ExpenseListInput = {}): Expense[] {
  const where = filters(input)
  return all<Expense>(`${SELECT} ${where} ORDER BY e.expense_date DESC, e.id DESC`, where.params)
}

export function getExpense(id: number): Expense {
  const row = get<Expense>(`${SELECT} WHERE e.id = @id`, { id })
  if (!row) throw notFound('Expense')
  return row
}

export function expenseCategoryTotals(input: ExpenseListInput = {}): CategoryTotal[] {
  const where = filters(input)
  return all<CategoryTotal>(
    `SELECT c.id AS categoryId, c.name AS categoryName, SUM(e.amount) AS total, COUNT(*) AS count
     FROM expenses e JOIN expense_categories c ON c.id = e.category_id
     ${where}
     GROUP BY c.id ORDER BY total DESC`,
    where.params
  )
}

export function saveExpense(input: ExpenseData, actor: SessionUser): Expense {
  return inTransaction(() => {
    assertDayEditable(input.expenseDate, actor)
    assertPaymentMethodAllowed(input.method)
    const values = {
      expenseDate: input.expenseDate,
      categoryId: input.categoryId,
      amount: input.amount,
      method: input.method,
      description: input.description
    }
    if (input.id) {
      const before = getExpense(input.id)
      assertDayEditable(before.expenseDate, actor)
      if (before.categoryId !== input.categoryId) assertCategoryUsable(input.categoryId)
      let receiptPath = before.receiptPath
      if (input.removeReceipt) receiptPath = null
      if (input.receiptToken) receiptPath = storePickedFile(input.receiptToken, 'receipts')
      run(
        `UPDATE expenses SET expense_date = @expenseDate, category_id = @categoryId, amount = @amount,
           method = @method, description = @description, receipt_path = @receiptPath
         WHERE id = @id`,
        { ...values, receiptPath, id: input.id }
      )
      const after = getExpense(input.id)
      audit(actor.id, 'update', 'expenses', input.id, before, after)
      return after
    }
    assertCategoryUsable(input.categoryId)
    const receiptPath = input.receiptToken ? storePickedFile(input.receiptToken, 'receipts') : null
    const { lastId } = run(
      `INSERT INTO expenses (expense_date, category_id, amount, method, description, receipt_path, created_by)
       VALUES (@expenseDate, @categoryId, @amount, @method, @description, @receiptPath, @userId)`,
      { ...values, receiptPath, userId: actor.id }
    )
    const created = getExpense(lastId)
    audit(actor.id, 'create', 'expenses', lastId, null, created)
    return created
  })
}

/** Owner only (checked by the route). The full record is kept in the audit log. */
export function deleteExpense(id: number, actor: SessionUser): void {
  inTransaction(() => {
    const before = getExpense(id)
    run('DELETE FROM expenses WHERE id = @id', { id })
    audit(actor.id, 'delete', 'expenses', id, before, null)
  })
}

export async function openExpenseReceipt(id: number): Promise<void> {
  await openStoredFile(getExpense(id).receiptPath)
}
