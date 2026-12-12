import { z } from 'zod'
import {
  BILL_STATUSES,
  DEFAULT_IDLE_MINUTES,
  CHEQUE_DIRECTIONS,
  CHEQUE_STATUSES,
  PAYMENT_METHODS,
  ROLES
} from './constants'
import { isIsoDate, ISO_MONTH_RE, todayIso } from './dates'

/**
 * Validation rules shared by the forms (renderer) and the IPC handlers (main).
 * The main process always re-validates: forms are a convenience, not the guard.
 */

const trimmed = (max = 200) => z.string().trim().max(max)
const optionalText = (max = 500) =>
  z
    .string()
    .trim()
    .max(max)
    .nullish()
    .transform((v) => (v ? v : null))

export const isoDate = z.string().refine(isIsoDate, 'Enter a valid date (YYYY-MM-DD)')
/** A date that is today or earlier, by this PC's clock, checked each time a form is saved. */
export const pastOrToday = isoDate.refine(
  (d) => d <= todayIso(),
  'This date cannot be in the future'
)
export const isoMonth = z.string().regex(ISO_MONTH_RE, 'Enter a valid month (YYYY-MM)')
export const id = z.number().int().positive()
export const idInput = z.object({ id })
export const cents = z
  .number()
  .int('Amount must be in whole cents')
  .min(0, 'Amount cannot be negative')
export const positiveCents = cents.refine((v) => v > 0, 'Amount must be more than zero')
export const pin = z.string().regex(/^\d{4,8}$/, 'PIN must be 4 to 8 digits')
/** New owner PINs need 6 to 8 digits. Existing shorter owner PINs still sign in. */
export const OWNER_PIN_RE = /^\d{6,8}$/
export const OWNER_PIN_MESSAGE = 'An owner PIN must be 6 to 8 digits'
export const ownerPin = z.string().regex(OWNER_PIN_RE, OWNER_PIN_MESSAGE)

export const dateRange = z
  .object({ from: isoDate, to: isoDate })
  .refine((r) => r.from <= r.to, { message: 'Start date must be before end date', path: ['to'] })

// ---------- Users ----------

export const loginInput = z.object({
  username: trimmed(50).min(1, 'Enter your username'),
  pin: z.string().min(1, 'Enter your PIN')
})

export const setupOwnerInput = z.object({
  username: trimmed(50).min(3, 'Username needs at least 3 characters'),
  pin: ownerPin,
  shopName: trimmed(120).min(1, 'Enter the shop name')
})

export const userCreateInput = z
  .object({
    username: trimmed(50).min(3, 'Username needs at least 3 characters'),
    pin,
    role: z.enum(ROLES)
  })
  .superRefine((u, ctx) => {
    if (u.role === 'owner' && !OWNER_PIN_RE.test(u.pin))
      ctx.addIssue({ code: 'custom', message: OWNER_PIN_MESSAGE, path: ['pin'] })
  })

export const userUpdateInput = z.object({
  id,
  role: z.enum(ROLES).optional(),
  isActive: z.boolean().optional(),
  pin: pin.optional()
})

export const changePinInput = z.object({ currentPin: z.string().min(1), newPin: pin })

// ---------- Settings ----------

export const settingsInput = z.object({
  shopName: trimmed(120).min(1, 'Enter the shop name'),
  shopAddress: trimmed(300),
  shopPhone: trimmed(50),
  shopTaxRegNo: trimmed(50),
  currency: trimmed(10).min(1, 'Enter a currency code'),
  decimals: z.number().int().min(0).max(2),
  reminderDays: z.number().int().min(1, 'At least 1 day').max(60, 'At most 60 days'),
  salesTaxInclusive: z.boolean(),
  expensePaymentMethods: z
    .array(trimmed(40).min(1))
    .min(1, 'Keep at least one payment method')
    .max(20, 'At most 20 payment methods'),
  autoBackup: z.boolean(),
  idleMinutes: z
    .number()
    .int()
    .min(0, 'Use 0 to never sign out')
    .max(240, 'At most 240 minutes')
    .default(DEFAULT_IDLE_MINUTES)
})

export const taxRateInput = z.object({
  id: id.optional(),
  name: trimmed(60).min(1, 'Enter a name, e.g. VAT'),
  ratePercent: z.number().min(0, 'Rate cannot be negative').max(100, 'Rate cannot exceed 100%'),
  effectiveFrom: isoDate
})

export const categoryInput = z.object({
  id: id.optional(),
  name: trimmed(60).min(1, 'Enter a category name'),
  isActive: z.boolean().optional()
})

// ---------- Suppliers ----------

export const supplierInput = z.object({
  id: id.optional(),
  name: trimmed(150).min(1, 'Enter the supplier name'),
  contactPerson: optionalText(100),
  phone: optionalText(50),
  email: z
    .string()
    .trim()
    .max(150)
    .nullish()
    .transform((v) => (v ? v : null))
    .refine((v) => v === null || /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(v), 'Enter a valid email'),
  address: optionalText(300),
  taxRegNo: optionalText(50),
  creditDays: z.number().int().min(0, 'Cannot be negative').max(365, 'At most 365 days')
})

export const supplierListInput = z
  .object({
    search: z.string().trim().max(100).optional(),
    includeInactive: z.boolean().optional()
  })
  .optional()

export const supplierActiveInput = z.object({ id, isActive: z.boolean() })

// ---------- Bills ----------

const billBase = z.object({
  supplierId: id,
  invoiceNo: trimmed(60).min(1, 'Enter the invoice number'),
  invoiceDate: isoDate,
  receivedDate: isoDate,
  dueDate: isoDate,
  subtotal: cents,
  taxAmount: cents,
  total: positiveCents,
  notes: optionalText(1000),
  attachmentToken: z.string().max(100).nullish(),
  removeAttachment: z.boolean().optional()
})

type BillBase = z.infer<typeof billBase>

const billRules = (b: BillBase, ctx: z.RefinementCtx): void => {
  if (b.dueDate < b.invoiceDate)
    ctx.addIssue({
      code: 'custom',
      message: 'Due date cannot be before the invoice date',
      path: ['dueDate']
    })
  if (b.receivedDate < b.invoiceDate)
    ctx.addIssue({
      code: 'custom',
      message: 'Received date cannot be before the invoice date',
      path: ['receivedDate']
    })
  if (b.subtotal + b.taxAmount !== b.total)
    ctx.addIssue({
      code: 'custom',
      message: 'Total must equal amount before tax plus tax',
      path: ['total']
    })
}

export const billInput = billBase.extend({ id: id.optional() }).superRefine(billRules)

const billFilters = z.object({
  supplierId: id.optional(),
  status: z.enum(BILL_STATUSES).optional(),
  month: isoMonth.optional(),
  dueFrom: isoDate.optional(),
  dueTo: isoDate.optional(),
  search: z.string().trim().max(60).optional(),
  includeVoid: z.boolean().optional(),
  unpaidOnly: z.boolean().optional()
})

export const billListInput = billFilters.optional()

/** One page of bills for the Bills screen, filtered and counted in the database. */
export const billPageInput = billFilters.extend({
  page: z.number().int().min(1).max(100_000),
  pageSize: z.number().int().min(10).max(100)
})

export const billVoidInput = z.object({ id, reason: trimmed(300).min(1, 'Give a reason') })

// ---------- Payments ----------

export const paymentInput = z
  .object({
    billId: id,
    paymentDate: pastOrToday,
    amount: positiveCents,
    method: z.enum(PAYMENT_METHODS),
    referenceNo: optionalText(60),
    notes: optionalText(500),
    cheque: z
      .object({
        chequeNo: trimmed(30).min(1, 'Enter the cheque number'),
        bank: trimmed(80).min(1, 'Enter the bank'),
        branch: optionalText(80),
        chequeDate: isoDate
      })
      .optional()
  })
  .superRefine((p, ctx) => {
    if (p.method === 'cheque' && !p.cheque)
      ctx.addIssue({ code: 'custom', message: 'Enter the cheque details', path: ['cheque'] })
  })

export const paymentListInput = z
  .object({
    from: isoDate.optional(),
    to: isoDate.optional(),
    supplierId: id.optional(),
    billId: id.optional(),
    method: z.enum(PAYMENT_METHODS).optional(),
    includeReversed: z.boolean().optional()
  })
  .optional()

export const paymentReverseInput = z.object({ id, reason: trimmed(300).min(1, 'Give a reason') })

// ---------- Cheques ----------

export const chequeInput = z.object({
  id: id.optional(),
  direction: z.enum(CHEQUE_DIRECTIONS),
  partyName: trimmed(150).min(1, 'Enter the name'),
  supplierId: id.nullish(),
  chequeNo: trimmed(30).min(1, 'Enter the cheque number'),
  bank: trimmed(80).min(1, 'Enter the bank'),
  branch: optionalText(80),
  chequeDate: isoDate,
  amount: positiveCents,
  receivedDate: isoDate.nullish(),
  notes: optionalText(500)
})

export const chequeListInput = z
  .object({
    direction: z.enum(CHEQUE_DIRECTIONS).optional(),
    status: z.enum(CHEQUE_STATUSES).optional(),
    from: isoDate.optional(),
    to: isoDate.optional(),
    supplierId: id.optional()
  })
  .optional()

export const chequeStatusInput = z
  .object({
    id,
    status: z.enum(CHEQUE_STATUSES),
    date: pastOrToday,
    reason: optionalText(300)
  })
  .superRefine((c, ctx) => {
    if (c.status === 'bounced' && !c.reason)
      ctx.addIssue({
        code: 'custom',
        message: 'Give the reason the cheque bounced',
        path: ['reason']
      })
  })

// ---------- Daily sales ----------

export const dailySaleInput = z.object({
  saleDate: isoDate,
  cash: cents,
  card: cents,
  bankTransfer: cents,
  cheque: cents,
  credit: cents,
  taxAmount: cents.nullish(),
  billCount: z.number().int().min(0).nullish(),
  notes: optionalText(1000),
  lock: z.boolean().optional()
})

export const dateInput = z.object({ date: isoDate })
export const monthInput = z.object({ month: isoMonth })

// ---------- Expenses ----------

export const expenseInput = z.object({
  id: id.optional(),
  expenseDate: pastOrToday,
  categoryId: id,
  amount: positiveCents,
  method: trimmed(40).min(1, 'Pick a payment method'),
  description: optionalText(500),
  receiptToken: z.string().max(100).nullish(),
  removeReceipt: z.boolean().optional()
})

export const expenseListInput = z
  .object({
    from: isoDate.optional(),
    to: isoDate.optional(),
    categoryId: id.optional()
  })
  .optional()

// ---------- Reports ----------

export const supplierStatementInput = z
  .object({ supplierId: id, from: isoDate, to: isoDate })
  .refine((r) => r.from <= r.to, { message: 'Start date must be before end date', path: ['to'] })

export const auditListInput = z
  .object({
    from: isoDate.optional(),
    to: isoDate.optional(),
    tableName: z.string().max(40).optional(),
    userId: id.optional(),
    limit: z.number().int().min(1).max(1000).optional(),
    offset: z.number().int().min(0).optional()
  })
  .optional()

export type LoginInput = z.input<typeof loginInput>
export type SetupOwnerInput = z.input<typeof setupOwnerInput>
export type UserCreateInput = z.input<typeof userCreateInput>
export type UserUpdateInput = z.input<typeof userUpdateInput>
export type ChangePinInput = z.input<typeof changePinInput>
export type SettingsInput = z.input<typeof settingsInput>
export type TaxRateInput = z.input<typeof taxRateInput>
export type CategoryInput = z.input<typeof categoryInput>
export type SupplierInput = z.input<typeof supplierInput>
export type SupplierListInput = z.input<typeof supplierListInput>
export type BillInput = z.input<typeof billInput>
export type BillListInput = z.input<typeof billListInput>
export type BillPageInput = z.input<typeof billPageInput>
export type PaymentInput = z.input<typeof paymentInput>
export type PaymentListInput = z.input<typeof paymentListInput>
export type ChequeInput = z.input<typeof chequeInput>
export type ChequeListInput = z.input<typeof chequeListInput>
export type ChequeStatusInput = z.input<typeof chequeStatusInput>
export type DailySaleInput = z.input<typeof dailySaleInput>
export type ExpenseInput = z.input<typeof expenseInput>
export type ExpenseListInput = z.input<typeof expenseListInput>
export type DateRangeInput = z.input<typeof dateRange>
export type SupplierStatementInput = z.input<typeof supplierStatementInput>
export type AuditListInput = z.input<typeof auditListInput>

/** Parsed (output) shapes, as the main process receives them after validation. */
export type SupplierData = z.output<typeof supplierInput>
export type BillData = z.output<typeof billInput>
export type BillListData = z.output<typeof billListInput>
export type BillPageData = z.output<typeof billPageInput>
export type PaymentData = z.output<typeof paymentInput>
export type ChequeData = z.output<typeof chequeInput>
export type ChequeStatusData = z.output<typeof chequeStatusInput>
export type DailySaleData = z.output<typeof dailySaleInput>
export type ExpenseData = z.output<typeof expenseInput>
