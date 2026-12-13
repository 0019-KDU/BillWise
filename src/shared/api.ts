import type { Cents } from './money'
import type * as S from './schemas'
import type {
  AppSettings,
  AuditEntry,
  AuthStatus,
  BackupInfo,
  Bill,
  CategoryTotal,
  Cheque,
  DailySale,
  DashboardData,
  DayView,
  Expense,
  ExpenseCategory,
  IncomeSummaryRow,
  MonthlyReport,
  Paged,
  Payment,
  PickedFile,
  ProfitAndLoss,
  SessionUser,
  Supplier,
  SupplierStatement,
  SupplierWithBalance,
  TaxRate,
  TaxSummary,
  User
} from './types'
import type { Language } from './i18n'

/**
 * The full contract between the React screens and the main process.
 * Each method maps to the IPC method name `<module>.<method>`, e.g. `bills.list`.
 * The main process implements every method in `src/main/ipc/routes`.
 */

type IdInput = { id: number }

export interface AuthApi {
  status(): Promise<AuthStatus>
  setupOwner(input: S.SetupOwnerInput): Promise<SessionUser>
  login(input: S.LoginInput): Promise<SessionUser>
  logout(): Promise<void>
  changePin(input: S.ChangePinInput): Promise<void>
  /** The user is active: keeps the session from timing out. */
  touch(): Promise<void>
}

export interface UsersApi {
  list(): Promise<User[]>
  create(input: S.UserCreateInput): Promise<User>
  update(input: S.UserUpdateInput): Promise<User>
}

export interface SettingsApi {
  get(): Promise<AppSettings>
  update(input: S.SettingsInput): Promise<AppSettings>
  setLogo(input: { token: string | null }): Promise<AppSettings>
  logoDataUrl(): Promise<string | null>
  taxRates(): Promise<TaxRate[]>
  saveTaxRate(input: S.TaxRateInput): Promise<TaxRate>
  deleteTaxRate(input: IdInput): Promise<void>
  rateOn(input: { date: string }): Promise<TaxRate | null>
  categories(input?: { includeInactive?: boolean }): Promise<ExpenseCategory[]>
  saveCategory(input: S.CategoryInput): Promise<ExpenseCategory>
}

export interface SuppliersApi {
  list(input?: S.SupplierListInput): Promise<SupplierWithBalance[]>
  get(input: IdInput): Promise<SupplierWithBalance>
  save(input: S.SupplierInput): Promise<Supplier>
  setActive(input: { id: number; isActive: boolean }): Promise<Supplier>
}

export type BillToPay = Bill & { runningTotal: Cents }

export interface BillPage {
  rows: Bill[]
  /** Bills matching the filters, across all pages. */
  total: number
  /** Balance left to pay on the matching bills, void bills excluded. */
  totalBalance: Cents
}

export interface BillsApi {
  list(input?: S.BillListInput): Promise<Bill[]>
  page(input: S.BillPageInput): Promise<BillPage>
  get(input: IdInput): Promise<Bill>
  save(input: S.BillInput): Promise<Bill>
  void(input: { id: number; reason: string }): Promise<Bill>
  nextToPay(): Promise<BillToPay[]>
  openAttachment(input: IdInput): Promise<void>
}

export interface PaymentsApi {
  list(input?: S.PaymentListInput): Promise<Payment[]>
  create(input: S.PaymentInput): Promise<Payment>
  reverse(input: { id: number; reason: string }): Promise<Payment>
}

export interface ChequesApi {
  list(input?: S.ChequeListInput): Promise<Cheque[]>
  get(input: IdInput): Promise<Cheque>
  save(input: S.ChequeInput): Promise<Cheque>
  setStatus(input: S.ChequeStatusInput): Promise<Cheque>
  pendingTotals(): Promise<{ received: Cents; issued: Cents }>
}

export interface SalesApi {
  day(input: { date: string }): Promise<DayView>
  save(input: S.DailySaleInput): Promise<DailySale>
  lock(input: { date: string }): Promise<DailySale>
  unlock(input: { date: string }): Promise<DailySale>
  list(input: { month: string }): Promise<DailySale[]>
}

export interface ExpensesApi {
  list(input?: S.ExpenseListInput): Promise<Expense[]>
  save(input: S.ExpenseInput): Promise<Expense>
  delete(input: IdInput): Promise<void>
  categoryTotals(input?: S.ExpenseListInput): Promise<CategoryTotal[]>
  openReceipt(input: IdInput): Promise<void>
}

export interface TaxApi {
  summary(input: { month: string }): Promise<TaxSummary>
  income(input: { year: number }): Promise<IncomeSummaryRow[]>
}

export interface DashboardApi {
  get(): Promise<DashboardData>
}

export const REPORT_KINDS = [
  'monthly',
  'supplier-statement',
  'outstanding',
  'cheque-register',
  'profit-loss'
] as const
export type ReportKind = (typeof REPORT_KINDS)[number]

export interface ReportsApi {
  monthly(input: { month: string }): Promise<MonthlyReport>
  supplierStatement(input: S.SupplierStatementInput): Promise<SupplierStatement>
  outstanding(): Promise<Bill[]>
  chequeRegister(input: S.DateRangeInput): Promise<Cheque[]>
  profitAndLoss(input: S.DateRangeInput): Promise<ProfitAndLoss>
  exportPdf(input: {
    report: ReportKind
    params: Record<string, string>
  }): Promise<{ saved: boolean; path?: string }>
  /** Open a PDF that was exported in this session. */
  openExported(input: { path: string }): Promise<void>
}

export interface BackupStatus {
  databasePath: string
  folder: string
  autoBackup: boolean
  backups: BackupInfo[]
}

export interface BackupApi {
  status(): Promise<BackupStatus>
  chooseFolder(): Promise<string | null>
  backupNow(): Promise<BackupInfo | null>
  restore(): Promise<{ restored: boolean; missingFiles?: number }>
}

export interface AuditApi {
  list(input?: S.AuditListInput): Promise<Paged<AuditEntry>>
}

export interface FilesApi {
  pick(input: { kind: 'document' | 'image' }): Promise<PickedFile | null>
}

export interface SystemInfo {
  version: string
  schemaVersion: number
  databasePath: string
  dataFolder: string
}

export interface SystemApi {
  info(): Promise<SystemInfo>
  openDataFolder(): Promise<void>
  /** Open the folder with BillWise's log files, to send them for support. */
  openLogsFolder(): Promise<void>
  /** The screen language, for the main process's own dialogs. */
  setLanguage(input: { language: Language }): Promise<void>
}

/** Where the automatic update is. `disabled` in development runs. */
export interface UpdateStatus {
  state: 'disabled' | 'idle' | 'checking' | 'none' | 'downloading' | 'ready' | 'error'
  currentVersion: string
  /** The new version, while it downloads or once it is ready. */
  version?: string
  percent?: number
  message?: string
}

export interface UpdatesApi {
  status(): Promise<UpdateStatus>
  /** Look for a new version now (owner, from Settings). */
  check(): Promise<UpdateStatus>
  /** Close BillWise, install the downloaded update and start again. */
  installNow(): Promise<void>
}

export interface BillWiseApi {
  auth: AuthApi
  users: UsersApi
  settings: SettingsApi
  suppliers: SuppliersApi
  bills: BillsApi
  payments: PaymentsApi
  cheques: ChequesApi
  sales: SalesApi
  expenses: ExpensesApi
  tax: TaxApi
  dashboard: DashboardApi
  reports: ReportsApi
  backup: BackupApi
  audit: AuditApi
  files: FilesApi
  system: SystemApi
  updates: UpdatesApi
}
