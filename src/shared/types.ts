import type { BillStatus, ChequeDirection, ChequeStatus, PaymentMethod, Role } from './constants'
import type { Cents } from './money'

/** Fields every stored record carries. */
export interface RecordMeta {
  id: number
  createdAt: string
  updatedAt: string
  createdBy: number | null
}

export interface Paged<T> {
  rows: T[]
  total: number
}

// ---------- Users ----------

export interface SessionUser {
  id: number
  username: string
  role: Role
}

export interface User extends RecordMeta {
  username: string
  role: Role
  isActive: boolean
}

export interface AuthStatus {
  needsSetup: boolean
  user: SessionUser | null
  shopName: string
}

// ---------- Settings ----------

export interface AppSettings {
  shopName: string
  shopAddress: string
  shopPhone: string
  shopTaxRegNo: string
  logoPath: string | null
  currency: string
  decimals: number
  reminderDays: number
  salesTaxInclusive: boolean
  expensePaymentMethods: string[]
  backupFolder: string | null
  autoBackup: boolean
  /** Sign out after this many minutes without use; 0 never signs out. */
  idleMinutes: number
}

export interface TaxRate extends RecordMeta {
  name: string
  ratePercent: number
  effectiveFrom: string
}

export interface ExpenseCategory extends RecordMeta {
  name: string
  isActive: boolean
}

// ---------- Suppliers ----------

export interface Supplier extends RecordMeta {
  name: string
  contactPerson: string | null
  phone: string | null
  email: string | null
  address: string | null
  taxRegNo: string | null
  creditDays: number
  isActive: boolean
}

export interface SupplierWithBalance extends Supplier {
  outstanding: Cents
  overdue: Cents
  openBills: number
}

// ---------- Bills ----------

export interface Bill extends RecordMeta {
  supplierId: number
  supplierName: string
  invoiceNo: string
  invoiceDate: string
  receivedDate: string
  dueDate: string
  subtotal: Cents
  taxAmount: Cents
  total: Cents
  paidAmount: Cents
  balance: Cents
  status: BillStatus
  isOverdue: boolean
  isVoid: boolean
  voidReason: string | null
  attachmentPath: string | null
  notes: string | null
}

// ---------- Payments ----------

export interface Payment extends RecordMeta {
  billId: number
  invoiceNo: string
  supplierId: number
  supplierName: string
  paymentDate: string
  amount: Cents
  method: PaymentMethod
  referenceNo: string | null
  chequeId: number | null
  chequeNo: string | null
  chequeBank: string | null
  chequeStatus: ChequeStatus | null
  notes: string | null
  isReversed: boolean
  reversedAt: string | null
  reverseReason: string | null
}

// ---------- Cheques ----------

export interface Cheque extends RecordMeta {
  direction: ChequeDirection
  partyName: string
  supplierId: number | null
  chequeNo: string
  bank: string
  branch: string | null
  chequeDate: string
  amount: Cents
  status: ChequeStatus
  receivedDate: string | null
  depositedDate: string | null
  clearedDate: string | null
  bouncedDate: string | null
  cancelledDate: string | null
  bounceReason: string | null
  notes: string | null
  paymentId: number | null
  billId: number | null
  invoiceNo: string | null
}

// ---------- Daily sales ----------

export interface DailySale extends RecordMeta {
  saleDate: string
  cash: Cents
  card: Cents
  bankTransfer: Cents
  cheque: Cents
  credit: Cents
  total: Cents
  taxAmount: Cents
  billCount: number | null
  notes: string | null
  isLocked: boolean
  lockedAt: string | null
}

export interface DayView {
  date: string
  sale: DailySale | null
  expenses: Expense[]
  expenseTotal: Cents
  net: Cents
  taxRatePercent: number | null
}

// ---------- Expenses ----------

export interface Expense extends RecordMeta {
  expenseDate: string
  categoryId: number
  categoryName: string
  amount: Cents
  method: string
  description: string | null
  receiptPath: string | null
}

export interface CategoryTotal {
  categoryId: number
  categoryName: string
  total: Cents
  count: number
}

// ---------- Tax ----------

export interface TaxSummary {
  month: string
  inputTax: Cents
  outputTax: Cents
  payable: Cents
  bills: Array<
    Pick<
      Bill,
      'id' | 'invoiceNo' | 'supplierName' | 'invoiceDate' | 'subtotal' | 'taxAmount' | 'total'
    >
  >
  sales: Array<Pick<DailySale, 'id' | 'saleDate' | 'total' | 'taxAmount'>>
  rates: TaxRate[]
}

export interface IncomeSummaryRow {
  month: string
  grossSales: Cents
  billsReceived: Cents
  expenses: Cents
  totalCosts: Cents
  netProfit: Cents
}

// ---------- Dashboard ----------

export interface DashboardData {
  today: string
  reminderDays: number
  todaySales: Cents
  todayExpenses: Cents
  totalUnpaid: Cents
  overdueAmount: Cents
  dueSoon: Bill[]
  overdue: Bill[]
  chequesToDeposit: Cheque[]
  chequesToFund: Cheque[]
  month: {
    month: string
    sales: Cents
    expenses: Cents
    billsPaid: Cents
    netProfit: Cents
  }
  salesChart: Array<{ date: string; total: Cents }>
}

// ---------- Reports ----------

export interface ProfitAndLoss {
  from: string
  to: string
  sales: Cents
  salesTax: Cents
  netSales: Cents
  purchases: Cents
  purchaseTax: Cents
  netPurchases: Cents
  expenses: Cents
  expensesByCategory: CategoryTotal[]
  totalCosts: Cents
  netProfit: Cents
}

export interface MonthlyReport {
  month: string
  from: string
  to: string
  generatedAt: string
  shop: Pick<AppSettings, 'shopName' | 'shopAddress' | 'shopPhone' | 'shopTaxRegNo'> & {
    logoDataUrl: string | null
  }
  summary: {
    totalSales: Cents
    totalExpenses: Cents
    billsReceived: Cents
    billsPaid: Cents
    taxPayable: Cents
    netProfit: Cents
  }
  dailySales: DailySale[]
  expenses: Expense[]
  expensesByCategory: CategoryTotal[]
  billsReceived: Bill[]
  payments: Payment[]
  chequesReceived: Cheque[]
  chequesIssued: Cheque[]
  unpaidAtMonthEnd: Array<Bill & { balanceAtMonthEnd: Cents }>
  tax: { inputTax: Cents; outputTax: Cents; payable: Cents }
}

export interface SupplierStatementLine {
  date: string
  kind: 'bill' | 'payment'
  reference: string
  description: string
  debit: Cents
  credit: Cents
  balance: Cents
}

export interface SupplierStatement {
  supplier: Supplier
  from: string
  to: string
  openingBalance: Cents
  lines: SupplierStatementLine[]
  closingBalance: Cents
}

// ---------- Audit ----------

export interface AuditEntry {
  id: number
  userId: number | null
  username: string | null
  action: string
  tableName: string
  recordId: number | null
  oldValue: string | null
  newValue: string | null
  createdAt: string
}

// ---------- Files ----------

export interface PickedFile {
  token: string
  fileName: string
}

export interface BackupInfo {
  fileName: string
  path: string
  size: number
  modifiedAt: string
}
