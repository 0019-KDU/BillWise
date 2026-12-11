import { ZodError } from 'zod'
import type { ErrorCode, IpcError } from '../shared/ipc'
import type { SessionUser } from '../shared/types'

/** An error that is safe to show to the user. */
export class AppError extends Error {
  constructor(
    public code: ErrorCode,
    message: string,
    public field?: string
  ) {
    super(message)
    this.name = 'AppError'
  }
}

export const notFound = (what: string): AppError =>
  new AppError('NOT_FOUND', `${what} was not found.`)
export const forbidden = (message = 'You do not have permission to do this.'): AppError =>
  new AppError('FORBIDDEN', message)
export const rule = (message: string, field?: string): AppError =>
  new AppError('BUSINESS_RULE', message, field)
export const conflict = (message: string, field?: string): AppError =>
  new AppError('CONFLICT', message, field)

/** Throw unless the user is the owner. For checks that depend on the record, not just the route. */
export function requireOwner(user: SessionUser, message?: string): void {
  if (user.role !== 'owner') throw forbidden(message)
}

const UNIQUE_MESSAGES: Array<[RegExp, string, string?]> = [
  [
    /ux_bills_supplier_invoice|bills\.supplier_id/,
    'This supplier already has a bill with this invoice number.',
    'invoiceNo'
  ],
  [
    /ux_cheques_number|cheques\.direction/,
    'A cheque with this number already exists for this bank.',
    'chequeNo'
  ],
  [/daily_sales\.sale_date/, 'This day already has a sales entry.', 'saleDate'],
  [/users\.username/, 'That username is already taken.', 'username'],
  [/expense_categories\.name/, 'A category with this name already exists.', 'name'],
  [/tax_rates\.effective_from/, 'A tax rate already starts on this date.', 'effectiveFrom']
]

/** Turn any thrown value into an error the renderer can show. Internal details are logged, not sent. */
export function toIpcError(err: unknown): IpcError {
  if (err instanceof AppError) return { code: err.code, message: err.message, field: err.field }
  if (err instanceof ZodError) {
    const issue = err.issues[0]
    const field = issue?.path.length ? String(issue.path[issue.path.length - 1]) : undefined
    return { code: 'VALIDATION', message: issue?.message ?? 'Invalid input.', field }
  }
  const e = err as { code?: string; message?: string }
  if (typeof e?.code === 'string' && e.code.startsWith('SQLITE_CONSTRAINT')) {
    if (e.code === 'SQLITE_CONSTRAINT_UNIQUE') {
      const match = UNIQUE_MESSAGES.find(([re]) => re.test(e.message ?? ''))
      if (match) return { code: 'CONFLICT', message: match[1], field: match[2] }
      return { code: 'CONFLICT', message: 'This record already exists.' }
    }
    if (e.code === 'SQLITE_CONSTRAINT_FOREIGNKEY') {
      return { code: 'BUSINESS_RULE', message: 'This record is linked to other records.' }
    }
    return {
      code: 'BUSINESS_RULE',
      message: 'The values break a data rule. Check the dates and amounts.'
    }
  }
  console.error('[billwise] unexpected error', err)
  return { code: 'INTERNAL', message: 'Something went wrong. Please try again.' }
}
