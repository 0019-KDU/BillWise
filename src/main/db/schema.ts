import { sql } from 'drizzle-orm'
import { integer, real, sqliteTable, text } from 'drizzle-orm/sqlite-core'

/**
 * Drizzle table definitions. They mirror the SQL in `migrations.ts`, which is
 * the source of truth for the file on disk (indexes, checks, views, triggers).
 * Money columns hold whole cents; dates are ISO `YYYY-MM-DD` text.
 */

const now = sql`(strftime('%Y-%m-%dT%H:%M:%fZ', 'now'))`

const meta = {
  id: integer('id').primaryKey({ autoIncrement: true }),
  createdAt: text('created_at').notNull().default(now),
  updatedAt: text('updated_at').notNull().default(now),
  createdBy: integer('created_by')
}

export const users = sqliteTable('users', {
  ...meta,
  username: text('username').notNull(),
  pinHash: text('pin_hash').notNull(),
  role: text('role', { enum: ['owner', 'staff'] }).notNull(),
  isActive: integer('is_active', { mode: 'boolean' }).notNull().default(true)
})

export const settings = sqliteTable('settings', {
  ...meta,
  key: text('key').notNull(),
  value: text('value').notNull()
})

export const suppliers = sqliteTable('suppliers', {
  ...meta,
  name: text('name').notNull(),
  contactPerson: text('contact_person'),
  phone: text('phone'),
  email: text('email'),
  address: text('address'),
  taxRegNo: text('tax_reg_no'),
  creditDays: integer('credit_days').notNull().default(30),
  isActive: integer('is_active', { mode: 'boolean' }).notNull().default(true)
})

export const bills = sqliteTable('bills', {
  ...meta,
  supplierId: integer('supplier_id')
    .notNull()
    .references(() => suppliers.id),
  invoiceNo: text('invoice_no').notNull(),
  invoiceDate: text('invoice_date').notNull(),
  receivedDate: text('received_date').notNull(),
  dueDate: text('due_date').notNull(),
  subtotal: integer('subtotal').notNull(),
  taxAmount: integer('tax_amount').notNull().default(0),
  total: integer('total').notNull(),
  status: text('status', { enum: ['unpaid', 'partly_paid', 'paid'] })
    .notNull()
    .default('unpaid'),
  attachmentPath: text('attachment_path'),
  notes: text('notes'),
  isVoid: integer('is_void', { mode: 'boolean' }).notNull().default(false),
  voidReason: text('void_reason'),
  voidedAt: text('voided_at'),
  voidedBy: integer('voided_by')
})

export const cheques = sqliteTable('cheques', {
  ...meta,
  direction: text('direction', { enum: ['received', 'issued'] }).notNull(),
  partyName: text('party_name').notNull(),
  supplierId: integer('supplier_id').references(() => suppliers.id),
  chequeNo: text('cheque_no').notNull(),
  bank: text('bank').notNull(),
  branch: text('branch'),
  chequeDate: text('cheque_date').notNull(),
  amount: integer('amount').notNull(),
  status: text('status', {
    enum: ['pending', 'deposited', 'cleared', 'bounced', 'cancelled']
  })
    .notNull()
    .default('pending'),
  receivedDate: text('received_date'),
  depositedDate: text('deposited_date'),
  clearedDate: text('cleared_date'),
  bouncedDate: text('bounced_date'),
  cancelledDate: text('cancelled_date'),
  bounceReason: text('bounce_reason'),
  notes: text('notes')
})

export const payments = sqliteTable('payments', {
  ...meta,
  billId: integer('bill_id')
    .notNull()
    .references(() => bills.id),
  paymentDate: text('payment_date').notNull(),
  amount: integer('amount').notNull(),
  method: text('method', { enum: ['cash', 'bank_transfer', 'cheque'] }).notNull(),
  referenceNo: text('reference_no'),
  chequeId: integer('cheque_id').references(() => cheques.id),
  notes: text('notes'),
  isReversed: integer('is_reversed', { mode: 'boolean' }).notNull().default(false),
  reversedAt: text('reversed_at'),
  reversedBy: integer('reversed_by'),
  reverseReason: text('reverse_reason')
})

export const dailySales = sqliteTable('daily_sales', {
  ...meta,
  saleDate: text('sale_date').notNull(),
  cash: integer('cash').notNull().default(0),
  card: integer('card').notNull().default(0),
  bankTransfer: integer('bank_transfer').notNull().default(0),
  cheque: integer('cheque').notNull().default(0),
  credit: integer('credit').notNull().default(0),
  total: integer('total').notNull().default(0),
  taxAmount: integer('tax_amount').notNull().default(0),
  billCount: integer('bill_count'),
  notes: text('notes'),
  isLocked: integer('is_locked', { mode: 'boolean' }).notNull().default(false),
  lockedAt: text('locked_at'),
  lockedBy: integer('locked_by')
})

export const expenseCategories = sqliteTable('expense_categories', {
  ...meta,
  name: text('name').notNull(),
  isActive: integer('is_active', { mode: 'boolean' }).notNull().default(true)
})

export const expenses = sqliteTable('expenses', {
  ...meta,
  expenseDate: text('expense_date').notNull(),
  categoryId: integer('category_id')
    .notNull()
    .references(() => expenseCategories.id),
  amount: integer('amount').notNull(),
  method: text('method').notNull(),
  description: text('description'),
  receiptPath: text('receipt_path')
})

export const taxRates = sqliteTable('tax_rates', {
  ...meta,
  name: text('name').notNull(),
  ratePercent: real('rate_percent').notNull(),
  effectiveFrom: text('effective_from').notNull()
})

export const auditLog = sqliteTable('audit_log', {
  id: integer('id').primaryKey({ autoIncrement: true }),
  userId: integer('user_id'),
  action: text('action').notNull(),
  tableName: text('table_name').notNull(),
  recordId: integer('record_id'),
  oldValue: text('old_value'),
  newValue: text('new_value'),
  createdAt: text('created_at').notNull().default(now)
})
