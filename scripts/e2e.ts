import Database from 'better-sqlite3'
import { app, BrowserWindow, dialog } from 'electron'
import {
  existsSync,
  mkdirSync,
  readdirSync,
  readFileSync,
  rmSync,
  statSync,
  writeFileSync
} from 'fs'
import { tmpdir } from 'os'
import { join } from 'path'
import { closeDatabase, databasePath, getSqlite, openDatabase } from '../src/main/db/client'
import { MIGRATIONS, runMigrations, SCHEMA_VERSION } from '../src/main/db/migrations'
import { readZipEntries, readZipEntry, ZipWriter } from '../src/main/archive'
import { restoreFromFile, verifyBackupArchive } from '../src/main/services/backup'
import { getSessionUser, setSessionUser } from '../src/main/session'
import { hardenWindow, loadRenderer, PRELOAD_PATH, watchRenderer } from '../src/main/window'
import { registerIpc } from '../src/main/ipc'
import { ApiError, createClient } from './lib/client'
import { DEMO_LOGINS, lkr, seedDemoData, VAT_PERCENT, type DemoIds } from './lib/demo-data'
import { addDays, currentMonth, monthRange } from '../src/shared/dates'
import { formatMoney } from '../src/shared/money'
import type { BillWiseApi, ReportKind } from '../src/shared/api'
import type { ErrorCode } from '../src/shared/ipc'

/**
 * End-to-end test: a fresh database in a temp folder, the example data entered
 * through the real router, then every module checked. Nothing touches your real
 * BillWise data. Run with `npm run e2e`. The last run's database and PDFs stay in
 * %TEMP%\billwise-e2e until the next run.
 */

// One fixed folder, cleared at the start of each run. Chromium keeps a few cache
// files in it open until Electron exits, so it cannot be removed at the end.
const workDir = join(tmpdir(), 'billwise-e2e')
rmSync(workDir, { recursive: true, force: true })
mkdirSync(join(workDir, 'documents'), { recursive: true })
app.setPath('userData', workDir)
app.setPath('documents', join(workDir, 'documents'))
app.disableHardwareAcceleration()
// Log lines go to the log file only, so the test output stays readable.
process.env.BILLWISE_LOG_STDOUT = '0'

// ---------- Tiny test runner ----------

let passed = 0
const failures: string[] = []

async function check(name: string, fn: () => unknown): Promise<void> {
  try {
    await fn()
    passed++
    console.log(`  \x1b[32mPASS\x1b[0m ${name}`)
  } catch (err) {
    const msg = err instanceof Error ? err.message : String(err)
    failures.push(`${name}: ${msg}`)
    console.log(`  \x1b[31mFAIL\x1b[0m ${name}\n       ${msg}`)
  }
}

function section(title: string): void {
  console.log(`\n\x1b[1m${title}\x1b[0m`)
}

function eq<T>(actual: T, expected: T, label = 'value'): void {
  if (actual !== expected) {
    throw new Error(`${label}: expected ${JSON.stringify(expected)}, got ${JSON.stringify(actual)}`)
  }
}

function ok(condition: unknown, message: string): void {
  if (!condition) throw new Error(message)
}

async function rejects(
  promise: Promise<unknown>,
  code: ErrorCode,
  messagePart?: string
): Promise<void> {
  try {
    await promise
  } catch (err) {
    if (!(err instanceof ApiError)) throw err
    eq(err.code, code, `error code (${err.message})`)
    if (messagePart) {
      ok(
        err.message.toLowerCase().includes(messagePart.toLowerCase()),
        `message "${err.message}" does not mention "${messagePart}"`
      )
    }
    return
  }
  throw new Error(`expected a ${code} error, but the call succeeded`)
}

/** For calls made straight to a main-process service (not through the router). */
async function throwsWith(work: () => unknown, messagePart: string): Promise<string> {
  try {
    await work()
  } catch (err) {
    const msg = err instanceof Error ? err.message : String(err)
    ok(
      msg.toLowerCase().includes(messagePart.toLowerCase()),
      `"${msg}" does not mention "${messagePart}"`
    )
    return msg
  }
  throw new Error(`expected an error mentioning "${messagePart}", but it worked`)
}

function waitFor(
  emitter: { once(event: string, fn: (...args: unknown[]) => void): unknown },
  event: string,
  ms = 30_000
): Promise<void> {
  return new Promise((resolve, reject) => {
    const timer = setTimeout(() => reject(new Error(`no "${event}" within ${ms / 1000} s`)), ms)
    emitter.once(event, () => {
      clearTimeout(timer)
      resolve()
    })
  })
}

const pause = (ms: number): Promise<void> => new Promise((r) => setTimeout(r, ms))
const logText = (): string => readFileSync(join(workDir, 'logs', 'billwise.log'), 'utf8')

/** Stand in for the Open dialog, which a test cannot click. */
function nextOpenDialog(path: string): void {
  dialog.showOpenDialog = (async () => ({
    canceled: false,
    filePaths: [path]
  })) as unknown as typeof dialog.showOpenDialog
}

/** The database file inside a backup zip, written out so it can be opened. */
function databaseInBackup(zipPath: string, outName: string): string {
  const entry = readZipEntries(zipPath).find((e) => e.name === 'billwise.db')
  ok(entry, 'the backup has no database')
  const out = join(workDir, outName)
  writeFileSync(out, readZipEntry(zipPath, entry!))
  return out
}

const sum = (values: number[]): number => values.reduce((a, b) => a + b, 0)
const money = (c: number): string => formatMoney(c)

async function asOwner(api: BillWiseApi): Promise<void> {
  await api.auth.logout()
  await api.auth.login(DEMO_LOGINS.owner)
}

async function asStaff(api: BillWiseApi): Promise<void> {
  await api.auth.logout()
  await api.auth.login(DEMO_LOGINS.staff)
}

// ---------- Cross-checks between reports ----------

async function reportsAgree(api: BillWiseApi, ids: DemoIds, label: string): Promise<void> {
  const month = currentMonth()
  const { from, to } = monthRange(month)

  await check(`${label}: monthly report totals match the raw records`, async () => {
    const report = await api.reports.monthly({ month })
    const sales = await api.sales.list({ month })
    const expenses = await api.expenses.list({ from, to })
    const payments = await api.payments.list({ from, to })
    eq(report.summary.totalSales, sum(sales.map((s) => s.total)), 'total sales')
    eq(report.summary.totalExpenses, sum(expenses.map((e) => e.amount)), 'total expenses')
    eq(report.summary.billsPaid, sum(payments.map((p) => p.amount)), 'bills paid')
    eq(report.summary.taxPayable, report.tax.outputTax - report.tax.inputTax, 'tax payable')
  })

  await check(`${label}: profit and loss formula holds`, async () => {
    const pl = await api.reports.profitAndLoss({ from, to })
    eq(pl.netSales, pl.sales - pl.salesTax, 'net sales')
    eq(pl.netPurchases, pl.purchases - pl.purchaseTax, 'net purchases')
    eq(pl.netProfit, pl.netSales - pl.netPurchases - pl.expenses, 'net profit')
    eq(sum(pl.expensesByCategory.map((c) => c.total)), pl.expenses, 'expenses by category')
    const report = await api.reports.monthly({ month })
    eq(report.summary.netProfit, pl.netProfit, 'monthly report net profit')
  })

  await check(`${label}: tax page agrees with the monthly report`, async () => {
    const tax = await api.tax.summary({ month })
    const report = await api.reports.monthly({ month })
    eq(tax.payable, report.tax.payable, 'tax payable')
    eq(tax.outputTax, sum(tax.sales.map((s) => s.taxAmount)), 'output tax')
    eq(tax.inputTax, sum(tax.bills.map((b) => b.taxAmount)), 'input tax')
  })

  await check(`${label}: unpaid total is the same everywhere it is shown`, async () => {
    const dash = await api.dashboard.get()
    const outstanding = await api.reports.outstanding()
    const suppliers = await api.suppliers.list({ includeInactive: true })
    const next = await api.bills.nextToPay()
    const total = sum(outstanding.map((b) => b.balance))
    eq(dash.totalUnpaid, total, 'dashboard total unpaid')
    eq(sum(suppliers.map((s) => s.outstanding)), total, 'supplier balances')
    eq(next[next.length - 1]?.runningTotal ?? 0, total, 'next-to-pay running total')
    eq(
      dash.overdueAmount,
      sum(outstanding.filter((b) => b.isOverdue).map((b) => b.balance)),
      'overdue amount'
    )
  })

  await check(`${label}: supplier statements close at each supplier's balance`, async () => {
    for (const id of Object.values(ids.suppliers)) {
      const supplier = await api.suppliers.get({ id })
      const st = await api.reports.supplierStatement({
        supplierId: id,
        from: addDays(ids.today, -400),
        to: ids.today
      })
      eq(st.openingBalance, 0, `${supplier.name} opening balance`)
      eq(st.closingBalance, supplier.outstanding, `${supplier.name} closing balance`)
    }
  })

  await check(`${label}: income summary month equals the monthly report`, async () => {
    const rows = await api.tax.income({ year: Number(month.slice(0, 4)) })
    eq(rows.length, 12, 'months')
    const row = rows.find((r) => r.month === month)!
    const report = await api.reports.monthly({ month })
    eq(row.grossSales, report.summary.totalSales, 'gross sales')
    eq(row.netProfit, report.summary.netProfit, 'net profit')
  })
}

// ---------- The test run ----------

async function run(): Promise<void> {
  openDatabase()
  registerIpc()
  const host = new BrowserWindow({ show: false })
  const api = createClient(host.webContents)

  console.log(`Test data folder: ${workDir}`)

  section('1. Load example data through the real API')
  let ids: DemoIds | null = null
  await check(
    'owner setup, settings, staff, suppliers, bills, payments, cheques, sales, expenses',
    async () => {
      ids = await seedDemoData(api)
    }
  )
  if (!ids) throw new Error('Example data could not be loaded, so the other checks cannot run.')
  const demo: DemoIds = ids
  const { bills, suppliers, today } = demo
  const bill = (id: number) => api.bills.get({ id })
  const newBill = (supplierId: number, invoiceNo: string, extra: Record<string, unknown> = {}) =>
    api.bills.save({
      supplierId,
      invoiceNo,
      invoiceDate: today,
      receivedDate: today,
      dueDate: today,
      subtotal: 100,
      taxAmount: 0,
      total: 100,
      ...extra
    })
  const sameBill = async (id: number, change: Record<string, unknown> = {}) => {
    const b = await bill(id)
    return api.bills.save({
      id: b.id,
      supplierId: b.supplierId,
      invoiceNo: b.invoiceNo,
      invoiceDate: b.invoiceDate,
      receivedDate: b.receivedDate,
      dueDate: b.dueDate,
      subtotal: b.subtotal,
      taxAmount: b.taxAmount,
      total: b.total,
      notes: b.notes,
      ...change
    })
  }
  const zeroSale = { cash: 100, card: 0, bankTransfer: 0, cheque: 0, credit: 0 }

  section('2. Sign-in, PINs and users')
  await check('app no longer asks for first-time setup', async () => {
    const s = await api.auth.status()
    eq(s.needsSetup, false, 'needsSetup')
    eq(s.shopName, 'Lanka Hardware Stores', 'shop name')
  })
  await check('setup cannot run twice', () =>
    rejects(
      api.auth.setupOwner({ username: 'x123', pin: '111111', shopName: 'X' }),
      'BUSINESS_RULE'
    )
  )
  await check('signed-out calls are refused', async () => {
    await api.auth.logout()
    await rejects(api.bills.list(), 'UNAUTHENTICATED')
  })
  await check('wrong PIN is refused', () =>
    rejects(
      api.auth.login({ username: 'owner', pin: '9999' }),
      'UNAUTHENTICATED',
      'Wrong username or PIN'
    )
  )
  await check('5 wrong PINs lock the name for 30 seconds', async () => {
    for (let i = 0; i < 5; i++) {
      await rejects(api.auth.login({ username: 'ghost', pin: '0000' }), 'UNAUTHENTICATED')
    }
    await rejects(
      api.auth.login({ username: 'ghost', pin: '0000' }),
      'UNAUTHENTICATED',
      'Too many wrong PINs'
    )
  })
  await check('owner signs in', async () => {
    eq((await api.auth.login(DEMO_LOGINS.owner)).role, 'owner', 'role')
  })
  await check('PIN must be 4 to 8 digits', () =>
    rejects(api.users.create({ username: 'kasun', pin: '12', role: 'staff' }), 'VALIDATION', 'PIN')
  )
  await check('username must be unique', () =>
    rejects(api.users.create({ username: 'nimal', pin: '4321', role: 'staff' }), 'CONFLICT')
  )
  await check('the last active owner cannot be deactivated', async () => {
    const owner = (await api.users.list()).find((u) => u.username === 'owner')!
    await rejects(
      api.users.update({ id: owner.id, isActive: false }),
      'BUSINESS_RULE',
      'at least one active owner'
    )
  })
  await check('a deactivated staff account cannot sign in', async () => {
    const temp = await api.users.create({ username: 'tempstaff', pin: '2468', role: 'staff' })
    await api.users.update({ id: temp.id, isActive: false })
    await rejects(api.auth.login({ username: 'tempstaff', pin: '2468' }), 'UNAUTHENTICATED')
    await api.auth.login(DEMO_LOGINS.owner)
  })
  await check('owner PINs need 6 to 8 digits; staff PINs can still be 4', async () => {
    await rejects(
      api.users.create({ username: 'partner', pin: '1234', role: 'owner' }),
      'VALIDATION',
      '6 to 8 digits'
    )
    await rejects(
      api.auth.changePin({ currentPin: DEMO_LOGINS.owner.pin, newPin: '4444' }),
      'VALIDATION',
      '6 to 8 digits'
    )
    const staff = (await api.users.list()).find((u) => u.username === 'nimal')!
    await api.users.update({ id: staff.id, pin: DEMO_LOGINS.staff.pin })
  })
  await check('change PIN checks the current PIN, then works', async () => {
    await rejects(api.auth.changePin({ currentPin: '000000', newPin: '444444' }), 'VALIDATION')
    await api.auth.changePin({ currentPin: DEMO_LOGINS.owner.pin, newPin: '444444' })
    await api.auth.logout()
    await api.auth.login({ username: 'owner', pin: '444444' })
    await api.auth.changePin({ currentPin: '444444', newPin: DEMO_LOGINS.owner.pin })
  })

  section('3. Suppliers')
  await check('deactivated supplier is hidden but kept', async () => {
    eq((await api.suppliers.list()).length, 5, 'active suppliers')
    eq((await api.suppliers.list({ includeInactive: true })).length, 6, 'all suppliers')
  })
  await check('search finds suppliers by name', async () => {
    const found = await api.suppliers.list({ search: 'steel' })
    eq(found.length, 1, 'matches')
    eq(found[0].name, 'Lanka Steel Traders', 'name')
  })
  await check('a deactivated supplier cannot get new bills', () =>
    rejects(newBill(suppliers.tools, 'GT-0100'), 'BUSINESS_RULE', 'deactivated')
  )
  await check('invalid email is refused', () =>
    rejects(
      api.suppliers.save({ name: 'Bad Email Co', email: 'not-an-email', creditDays: 30 }),
      'VALIDATION',
      'email'
    )
  )
  await check('supplier balance = its unpaid bills', async () => {
    const steel = await api.suppliers.get({ id: suppliers.steel })
    const b1 = await bill(bills.steelOverdue)
    const b2 = await bill(bills.steelNew)
    eq(steel.outstanding, b1.balance + b2.balance, 'Lanka Steel outstanding')
    eq(steel.openBills, 2, 'open bills')
  })

  section('4. Bills and their calculated status')
  const expected: Array<[keyof DemoIds['bills'], string, boolean]> = [
    ['toolsOld', 'paid', false],
    ['cementOld', 'paid', false],
    ['cementPaid', 'paid', false],
    ['cementPart', 'partly_paid', false],
    ['steelOverdue', 'partly_paid', true],
    ['steelNew', 'unpaid', false],
    ['paintsCheque', 'paid', false],
    ['paintsVoided', 'void', false],
    ['paintsReissued', 'unpaid', false],
    ['electricalsBounced', 'overdue', true],
    ['electricalsStaff', 'partly_paid', false],
    ['timberCash', 'paid', false]
  ]
  for (const [key, status, overdue] of expected) {
    const label = overdue && status !== 'overdue' ? `${status} and overdue` : status
    await check(`${key}: ${label}`, async () => {
      const b = await bill(bills[key])
      eq(b.status, status, 'status')
      eq(b.isOverdue, overdue, 'overdue flag')
      eq(b.total, b.subtotal + b.taxAmount, 'total = before tax + tax')
      eq(b.balance, b.total - b.paidAmount, 'balance')
    })
  }
  await check('half-paid cement bill has exactly half left', async () => {
    const b = await bill(bills.cementPart)
    eq(b.paidAmount, Math.round(b.total / 2), 'paid')
  })
  await check('due date comes from the supplier credit days', async () => {
    const b = await bill(bills.steelNew)
    eq(b.dueDate, addDays(b.invoiceDate, 45), 'due date')
  })
  await check('bill filters: overdue, unpaid only, by supplier, search, void', async () => {
    const overdue = await api.bills.list({ status: 'overdue' })
    ok(
      overdue.some((b) => b.id === bills.electricalsBounced),
      'overdue filter misses CE-3301'
    )
    const unpaid = await api.bills.list({ unpaidOnly: true })
    ok(
      unpaid.every((b) => b.balance > 0 && !b.isVoid),
      'unpaid filter returned a paid or void bill'
    )
    eq((await api.bills.list({ supplierId: suppliers.cement })).length, 3, 'cement bills')
    eq((await api.bills.list({ search: 'LS-55' })).length, 2, 'search LS-55')
    ok(!(await api.bills.list()).some((b) => b.isVoid), 'void bills show by default')
    eq((await api.bills.list({ status: 'void' })).length, 1, 'void filter')
  })
  await check('the same supplier cannot have the same invoice number twice', () =>
    rejects(newBill(suppliers.cement, 'tc-1001'), 'CONFLICT')
  )
  await check('another supplier can use the same invoice number', async () => {
    const b = await newBill(suppliers.steel, 'TC-1001')
    await api.bills.void({ id: b.id, reason: 'Test bill' })
  })
  await check('a voided invoice number can be used again', async () => {
    const b = await newBill(suppliers.paints, 'CP-0801', { dueDate: addDays(today, 30) })
    await api.bills.void({ id: b.id, reason: 'Test bill' })
  })
  await check('a void bill cannot be voided again or edited', async () => {
    await rejects(api.bills.void({ id: bills.paintsVoided, reason: 'again' }), 'BUSINESS_RULE')
    await rejects(sameBill(bills.paintsVoided, { notes: 'edit' }), 'BUSINESS_RULE')
  })
  await check('due date before invoice date is refused', () =>
    rejects(
      newBill(suppliers.cement, 'T-1', { dueDate: addDays(today, -1) }),
      'VALIDATION',
      'Due date'
    )
  )
  await check('total must equal amount before tax + tax', () =>
    rejects(newBill(suppliers.cement, 'T-2', { taxAmount: 18, total: 120 }), 'VALIDATION', 'Total')
  )
  await check('money must be whole cents and not negative', async () => {
    await rejects(newBill(suppliers.cement, 'T-3', { subtotal: 10.5, total: 10.5 }), 'VALIDATION')
    await rejects(
      api.expenses.save({ expenseDate: today, categoryId: 1, amount: -500, method: 'Cash' }),
      'VALIDATION'
    )
  })
  await check('impossible dates are refused', () =>
    rejects(api.sales.day({ date: '2026-02-30' }), 'VALIDATION')
  )
  await check('total cannot be cut below what is already paid', () =>
    rejects(
      sameBill(bills.cementPart, { subtotal: 100, taxAmount: 0, total: 100 }),
      'BUSINESS_RULE'
    )
  )
  await check('owner can edit a bill and the audit log keeps before and after', async () => {
    await sameBill(bills.steelNew, { notes: 'Roofing sheets (checked)' })
    const log = await api.audit.list({ tableName: 'bills', limit: 50 })
    ok(
      log.rows.some(
        (e) => e.action === 'update' && e.recordId === bills.steelNew && e.oldValue && e.newValue
      ),
      'no update entry with before and after'
    )
  })
  await check('next bills to pay are sorted by due date', async () => {
    const next = await api.bills.nextToPay()
    for (let i = 1; i < next.length; i++) {
      ok(next[i - 1].dueDate <= next[i].dueDate, 'not sorted by due date')
    }
  })

  section('5. Payments')
  await check('cannot pay more than the balance', async () => {
    const b = await bill(bills.cementPart)
    await rejects(
      api.payments.create({
        billId: b.id,
        paymentDate: today,
        amount: b.balance + 1,
        method: 'cash'
      }),
      'BUSINESS_RULE',
      'more than the balance'
    )
  })
  await check('cannot pay a void bill', () =>
    rejects(
      api.payments.create({
        billId: bills.paintsVoided,
        paymentDate: today,
        amount: 100,
        method: 'cash'
      }),
      'BUSINESS_RULE',
      'void'
    )
  )
  await check('cannot pay a bill that is already paid', () =>
    rejects(
      api.payments.create({
        billId: bills.timberCash,
        paymentDate: today,
        amount: 100,
        method: 'cash'
      }),
      'BUSINESS_RULE',
      'fully paid'
    )
  )
  await check('cheque payment needs cheque details', () =>
    rejects(
      api.payments.create({
        billId: bills.steelNew,
        paymentDate: today,
        amount: 100,
        method: 'cheque'
      }),
      'VALIDATION',
      'cheque'
    )
  )
  await check('paying then reversing restores the balance and keeps history', async () => {
    const before = await bill(bills.steelNew)
    const p = await api.payments.create({
      billId: before.id,
      paymentDate: today,
      amount: lkr(10_000),
      method: 'bank_transfer',
      referenceNo: 'TT-TEST'
    })
    eq((await bill(before.id)).status, 'partly_paid', 'status after payment')
    const reversed = await api.payments.reverse({
      id: p.id,
      reason: 'Entered against the wrong bill'
    })
    eq(reversed.isReversed, true, 'reversed')
    const after = await bill(before.id)
    eq(after.balance, before.balance, 'balance')
    eq(after.status, 'unpaid', 'status after reversal')
    const live = await api.payments.list({ billId: before.id })
    ok(!live.some((x) => x.id === p.id), 'reversed payment still in the normal list')
    const history = await api.payments.list({ billId: before.id, includeReversed: true })
    ok(
      history.some((x) => x.id === p.id),
      'reversed payment missing from history'
    )
    await rejects(
      api.payments.reverse({ id: p.id, reason: 'again' }),
      'BUSINESS_RULE',
      'already been reversed'
    )
  })
  await check('paying the full balance marks the bill paid', async () => {
    const b = await bill(bills.paintsReissued)
    const p = await api.payments.create({
      billId: b.id,
      paymentDate: today,
      amount: b.balance,
      method: 'cash'
    })
    eq((await bill(b.id)).status, 'paid', 'status')
    await api.payments.reverse({ id: p.id, reason: 'Undo test payment' })
    eq((await bill(b.id)).status, 'unpaid', 'status after undo')
  })

  await check('payment, expense and cheque dates cannot be in the future', async () => {
    const tomorrow = addDays(today, 1)
    await rejects(
      api.payments.create({
        billId: bills.steelNew,
        paymentDate: tomorrow,
        amount: 100,
        method: 'cash'
      }),
      'VALIDATION',
      'future'
    )
    const cats = await api.settings.categories()
    await rejects(
      api.expenses.save({
        expenseDate: tomorrow,
        categoryId: cats[0].id,
        amount: 100,
        method: 'Cash'
      }),
      'VALIDATION',
      'future'
    )
    await rejects(
      api.cheques.setStatus({
        id: demo.cheques.received.toDeposit,
        status: 'deposited',
        date: tomorrow
      }),
      'VALIDATION',
      'future'
    )
  })
  await check('a payment cannot be dated before its invoice', async () => {
    const b = await bill(bills.steelNew)
    await rejects(
      api.payments.create({
        billId: b.id,
        paymentDate: addDays(b.invoiceDate, -1),
        amount: 100,
        method: 'cash'
      }),
      'BUSINESS_RULE',
      'before the invoice date'
    )
  })

  section('6. Cheques')
  await check('bounced issued cheque reversed its payment and reopened the bill', async () => {
    eq((await api.cheques.get({ id: demo.cheques.issued.bounced })).status, 'bounced', 'cheque')
    const pays = await api.payments.list({
      billId: bills.electricalsBounced,
      includeReversed: true
    })
    eq(pays.length, 1, 'payments')
    eq(pays[0].isReversed, true, 'payment reversed')
    ok((pays[0].reverseReason ?? '').includes('bounced'), 'reason does not mention the bounce')
    const b = await bill(bills.electricalsBounced)
    eq(b.balance, b.total, 'balance')
  })
  await check('post-dated issued cheque is pending and listed "to fund"', async () => {
    eq((await api.cheques.get({ id: demo.cheques.issued.toFund })).status, 'pending', 'status')
    const dash = await api.dashboard.get()
    ok(
      dash.chequesToFund.some((x) => x.id === demo.cheques.issued.toFund),
      'not on dashboard'
    )
  })
  await check(
    'received cheque that is due is listed "to deposit", post-dated one is not',
    async () => {
      const dash = await api.dashboard.get()
      const ids2 = dash.chequesToDeposit.map((x) => x.id)
      ok(ids2.includes(demo.cheques.received.toDeposit), 'Perera Builders cheque missing')
      ok(!ids2.includes(demo.cheques.received.postDated), 'post-dated cheque listed too early')
    }
  )
  await check('pending cheque totals add up', async () => {
    const t = await api.cheques.pendingTotals()
    eq(t.received, lkr(64_750) + lkr(120_000), 'received pending')
    eq(
      t.issued,
      (await api.cheques.get({ id: demo.cheques.issued.toFund })).amount,
      'issued pending'
    )
  })
  await check('only allowed status moves are accepted', async () => {
    await rejects(
      api.cheques.setStatus({
        id: demo.cheques.received.cleared,
        status: 'deposited',
        date: today
      }),
      'BUSINESS_RULE'
    )
    await rejects(
      api.cheques.setStatus({ id: demo.cheques.issued.toFund, status: 'deposited', date: today }),
      'BUSINESS_RULE'
    )
    await rejects(
      api.cheques.setStatus({
        id: demo.cheques.received.postDated,
        status: 'bounced',
        date: today
      }),
      'VALIDATION',
      'reason'
    )
  })
  await check(
    'cheque numbers are unique per bank and direction, and nothing half-saves',
    async () => {
      await rejects(
        api.payments.create({
          billId: bills.steelNew,
          paymentDate: today,
          amount: 100,
          method: 'cheque',
          cheque: { chequeNo: '000451', bank: 'bank of ceylon', chequeDate: today }
        }),
        'CONFLICT'
      )
      eq((await bill(bills.steelNew)).paidAmount, 0, 'paid amount after the failed payment')
    }
  )
  await check('a linked cheque amount cannot change', async () => {
    const c = await api.cheques.get({ id: demo.cheques.issued.toFund })
    await rejects(
      api.cheques.save({
        id: c.id,
        direction: 'issued',
        partyName: c.partyName,
        supplierId: c.supplierId,
        chequeNo: c.chequeNo,
        bank: c.bank,
        chequeDate: c.chequeDate,
        amount: c.amount + 100
      }),
      'BUSINESS_RULE'
    )
  })
  await check('cancelling an issued cheque reverses its payment', async () => {
    const before = await bill(bills.steelNew)
    const p = await api.payments.create({
      billId: before.id,
      paymentDate: today,
      amount: lkr(50_000),
      method: 'cheque',
      cheque: { chequeNo: '000470', bank: 'Bank of Ceylon', chequeDate: today }
    })
    eq((await bill(before.id)).balance, before.balance - lkr(50_000), 'balance after payment')
    await api.cheques.setStatus({ id: p.chequeId!, status: 'cancelled', date: today })
    eq((await bill(before.id)).balance, before.balance, 'balance after cancel')
  })

  section('7. End of day sales')
  await check('sales cannot be entered for the future', () =>
    rejects(api.sales.save({ saleDate: addDays(today, 1), ...zeroSale }), 'BUSINESS_RULE', 'future')
  )
  await check('total = sum of channels, VAT worked out from the rate (tax inclusive)', async () => {
    const sales = await api.sales.list({ month: currentMonth() })
    ok(sales.length > 0, 'no sales this month')
    for (const s of sales) {
      eq(s.total, s.cash + s.card + s.bankTransfer + s.cheque + s.credit, `${s.saleDate} total`)
      eq(
        s.taxAmount,
        Math.round((s.total * VAT_PERCENT) / (100 + VAT_PERCENT)),
        `${s.saleDate} VAT`
      )
    }
  })
  await check('sales tax cannot be more than sales', () =>
    rejects(api.sales.save({ saleDate: today, ...zeroSale, taxAmount: 200 }), 'BUSINESS_RULE')
  )
  await check('end-of-day net = sales - expenses', async () => {
    const d = await api.sales.day({ date: today })
    eq(d.sale?.total, lkr(98_500 + 31_200 + 12_000 + 6_400), 'today sales')
    eq(d.net, (d.sale?.total ?? 0) - d.expenseTotal, 'net')
    eq(d.taxRatePercent, VAT_PERCENT, 'rate')
  })
  await check('saving a day twice updates the one entry', async () => {
    const yesterday = addDays(today, -1)
    const before = await api.sales.day({ date: yesterday })
    if (!before.sale) return
    const s = before.sale
    await api.sales.save({
      saleDate: yesterday,
      cash: s.cash,
      card: s.card,
      bankTransfer: s.bankTransfer,
      cheque: s.cheque,
      credit: s.credit,
      billCount: s.billCount,
      notes: 'Re-saved'
    })
    const after = await api.sales.day({ date: yesterday })
    eq(after.sale?.id, s.id, 'same entry')
    eq(after.sale?.notes, 'Re-saved', 'notes')
  })

  section('8. Expenses')
  await check('category totals equal the expense list', async () => {
    const { from, to } = monthRange(currentMonth())
    const list = await api.expenses.list({ from, to })
    const totals = await api.expenses.categoryTotals({ from, to })
    eq(sum(totals.map((t) => t.total)), sum(list.map((e) => e.amount)), 'totals')
  })
  await check('payment method must be one from Settings', async () => {
    const cats = await api.settings.categories()
    await rejects(
      api.expenses.save({
        expenseDate: today,
        categoryId: cats[0].id,
        amount: 100,
        method: 'Bitcoin'
      }),
      'BUSINESS_RULE'
    )
  })
  await check('a turned-off category cannot be used, and can be turned back on', async () => {
    const other = (await api.settings.categories()).find((c) => c.name === 'Other')!
    await api.settings.saveCategory({ id: other.id, name: other.name, isActive: false })
    await rejects(
      api.expenses.save({ expenseDate: today, categoryId: other.id, amount: 100, method: 'Cash' }),
      'BUSINESS_RULE',
      'turned off'
    )
    await api.settings.saveCategory({ id: other.id, name: other.name, isActive: true })
  })
  await check('owner can delete an expense and the audit log keeps it', async () => {
    const cats = await api.settings.categories()
    const e = await api.expenses.save({
      expenseDate: today,
      categoryId: cats[0].id,
      amount: 100,
      method: 'Cash',
      description: 'To delete'
    })
    await api.expenses.delete({ id: e.id })
    const list = await api.expenses.list({ from: today, to: today })
    ok(!list.some((x) => x.id === e.id), 'still listed')
    const log = await api.audit.list({ tableName: 'expenses', limit: 20 })
    ok(
      log.rows.some(
        (x) => x.action === 'delete' && x.recordId === e.id && x.oldValue?.includes('To delete')
      ),
      'no delete entry with the old record'
    )
  })

  section('9. Staff permissions')
  await asStaff(api)
  const lockedDay = addDays(today, -3)
  const firstCategory = (await api.settings.categories())[0].id
  const settingsNow = await api.settings.get()
  const forbiddenForStaff: Array<[string, () => Promise<unknown>]> = [
    [
      'record a payment',
      () =>
        api.payments.create({
          billId: bills.steelNew,
          paymentDate: today,
          amount: 100,
          method: 'cash'
        })
    ],
    ['reverse a payment', () => api.payments.reverse({ id: 1, reason: 'x' })],
    ['add a supplier', () => api.suppliers.save({ name: 'Staff Supplier', creditDays: 30 })],
    ['edit a saved bill', () => sameBill(bills.steelNew)],
    ['void a bill', () => api.bills.void({ id: bills.steelNew, reason: 'x' })],
    [
      'enter a cheque',
      () =>
        api.cheques.save({
          direction: 'received',
          partyName: 'X',
          chequeNo: '1',
          bank: 'B',
          chequeDate: today,
          amount: 100
        })
    ],
    ['change sales on a locked day', () => api.sales.save({ saleDate: lockedDay, ...zeroSale })],
    [
      'add an expense on a locked day',
      () =>
        api.expenses.save({
          expenseDate: lockedDay,
          categoryId: firstCategory,
          amount: 100,
          method: 'Cash'
        })
    ],
    ['unlock a day', () => api.sales.unlock({ date: lockedDay })],
    ['delete an expense', () => api.expenses.delete({ id: 1 })],
    ['open reports', () => api.reports.monthly({ month: currentMonth() })],
    ['open tax', () => api.tax.summary({ month: currentMonth() })],
    [
      'change settings',
      () => api.settings.update({ ...settingsNow, shopName: 'Changed by staff' })
    ],
    ['manage users', () => api.users.list()],
    ['back up', () => api.backup.backupNow()],
    ['read the audit log', () => api.audit.list({})]
  ]
  for (const [what, call] of forbiddenForStaff) {
    await check(`staff cannot ${what}`, () => rejects(call(), 'FORBIDDEN'))
  }
  await check('staff can view dashboard, bills, suppliers, sales and expenses', async () => {
    await api.dashboard.get()
    await api.bills.list()
    await api.suppliers.list()
    await api.sales.day({ date: today })
    await api.expenses.list({ from: today, to: today })
  })
  await check('staff can lock a day, then only the owner can unlock it', async () => {
    eq((await api.sales.lock({ date: today })).isLocked, true, 'locked')
    await rejects(api.sales.save({ saleDate: today, ...zeroSale }), 'FORBIDDEN')
    await asOwner(api)
    eq((await api.sales.unlock({ date: today })).isLocked, false, 'unlocked')
    await asStaff(api)
    const s = (await api.sales.day({ date: today })).sale!
    await api.sales.save({
      saleDate: today,
      cash: s.cash,
      card: s.card,
      bankTransfer: s.bankTransfer,
      cheque: s.cheque,
      credit: s.credit,
      billCount: s.billCount,
      notes: s.notes
    })
  })
  await asOwner(api)
  await check('owner can change a locked day', async () => {
    const d = await api.sales.day({ date: lockedDay })
    if (!d.sale) return
    eq(d.sale.isLocked, true, 'locked')
    const s = d.sale
    await api.sales.save({
      saleDate: lockedDay,
      cash: s.cash,
      card: s.card,
      bankTransfer: s.bankTransfer,
      cheque: s.cheque,
      credit: s.credit,
      billCount: s.billCount,
      notes: 'Corrected by owner'
    })
  })

  section('10. Dashboard')
  await check('today, this month and the 30-day chart', async () => {
    const dash = await api.dashboard.get()
    eq(dash.today, today, 'today')
    eq(dash.todaySales, lkr(98_500 + 31_200 + 12_000 + 6_400), 'today sales')
    eq(dash.salesChart.length, 30, 'chart days')
    eq(dash.salesChart[29].date, today, 'chart ends today')
    ok(
      dash.overdue.some((b) => b.id === bills.electricalsBounced),
      'overdue list misses CE-3301'
    )
    ok(
      dash.dueSoon.some((b) => b.id === bills.paintsReissued),
      'due soon misses CP-0802'
    )
  })

  await check('overdue total is the same on the dashboard, bill list and Bills page', async () => {
    const dash = await api.dashboard.get()
    const list = await api.bills.list({ status: 'overdue' })
    const page = await api.bills.page({ status: 'overdue', page: 1, pageSize: 100 })
    eq(sum(list.map((b) => b.balance)), dash.overdueAmount, 'bill list vs dashboard')
    eq(page.totalBalance, dash.overdueAmount, 'Bills page vs dashboard')
    eq(page.total, list.length, 'Bills page count')
    eq(dash.overdue.length, list.length, 'dashboard overdue list')
    const ids = new Set(list.map((b) => b.id))
    ok(ids.has(bills.steelOverdue), 'partly paid bill past its due date is missing')
    ok(ids.has(bills.electricalsBounced), 'unpaid bill past its due date is missing')
    for (const key of [
      'cementOld',
      'timberCash',
      'paintsVoided',
      'steelNew',
      'paintsReissued'
    ] as const) {
      ok(!ids.has(bills[key]), `${key} (paid, void or not yet due) is counted as overdue`)
    }
    ok(
      list.every((b) => b.isOverdue && b.balance > 0 && b.dueDate < today),
      'a listed bill is not past due with money owed'
    )
  })
  await check('Bills page: pages and totals match the full list', async () => {
    const all = await api.bills.list({ includeVoid: true })
    ok(all.length > 10, 'needs more than one page of bills')
    const p1 = await api.bills.page({ includeVoid: true, page: 1, pageSize: 10 })
    const p2 = await api.bills.page({ includeVoid: true, page: 2, pageSize: 10 })
    eq(p1.total, all.length, 'count')
    eq(p1.rows.length, 10, 'page 1 rows')
    eq(p2.rows.length, Math.min(10, all.length - 10), 'page 2 rows')
    ok(!p1.rows.some((a) => p2.rows.some((b) => b.id === a.id)), 'a bill is on two pages')
    eq(
      p1.totalBalance,
      sum(all.filter((b) => b.status !== 'void').map((b) => b.balance)),
      'total balance'
    )
    await rejects(api.bills.page({ page: 1, pageSize: 5000 }), 'VALIDATION')
  })

  section('11. Reports agree with each other')
  await reportsAgree(api, demo, 'after loading')
  await check('cheque register lists every cheque in the range', async () => {
    const reg = await api.reports.chequeRegister({
      from: addDays(today, -400),
      to: addDays(today, 30)
    })
    eq(reg.length, (await api.cheques.list()).length, 'cheques')
  })

  section('12. Backup')
  await check('Back up now writes a checked zip with the database and a manifest', async () => {
    const info = await api.backup.backupNow()
    ok(info && existsSync(info.path) && info.path.endsWith('.zip'), 'backup zip missing')
    ok(!existsSync(`${info!.path}.partial`), 'unfinished backup file left behind')
    const manifest = verifyBackupArchive(info!.path)
    eq(manifest.app, 'BillWise', 'manifest app')
    eq(manifest.schemaVersion, SCHEMA_VERSION, 'manifest schema version')
    ok(
      manifest.files.some((m) => m.path === 'billwise.db'),
      'manifest lists the database'
    )
    const copy = new Database(databaseInBackup(info!.path, 'backup-check.db'), { readonly: true })
    try {
      eq(copy.pragma('integrity_check', { simple: true }), 'ok', 'integrity')
      const n = (copy.prepare('SELECT COUNT(*) AS n FROM bills').get() as { n: number }).n
      eq(n, (await api.bills.list({ includeVoid: true })).length, 'bills in backup')
    } finally {
      copy.close()
    }
    eq((await api.backup.status()).backups.length, 1, 'listed backups')
  })

  section('13. PDF export (all report types)')
  const pdfDir = join(workDir, 'pdf')
  mkdirSync(pdfDir, { recursive: true })
  const range = { from: addDays(today, -60), to: today }
  const reports: Array<[ReportKind, Record<string, string>]> = [
    ['monthly', { month: currentMonth() }],
    ['supplier-statement', { supplierId: String(suppliers.cement), ...range }],
    ['outstanding', {}],
    ['cheque-register', range],
    ['profit-loss', range]
  ]
  for (const [report, params] of reports) {
    await check(`${report} PDF`, async () => {
      const target = join(pdfDir, `${report}.pdf`)
      // Stand in for the Save dialog, which a test cannot click.
      dialog.showSaveDialog = (async () => ({
        canceled: false,
        filePath: target
      })) as unknown as typeof dialog.showSaveDialog
      const res = await api.reports.exportPdf({ report, params })
      eq(res.saved, true, 'saved')
      eq(readFileSync(target).subarray(0, 4).toString(), '%PDF', 'file type')
      ok(statSync(target).size > 5_000, `PDF too small (${statSync(target).size} bytes)`)
    })
  }

  section('14. Audit log')
  await check('every kind of change is recorded with the user', async () => {
    const log = await api.audit.list({ limit: 1000 })
    const actions = new Set(log.rows.map((e) => `${e.tableName}.${e.action}`))
    const needed = [
      'users.create',
      'users.login',
      'suppliers.create',
      'bills.create',
      'bills.update',
      'bills.void',
      'payments.create',
      'payments.reverse',
      'cheques.create',
      'cheques.status',
      'daily_sales.create',
      'daily_sales.update',
      'daily_sales.lock',
      'daily_sales.unlock',
      'expenses.create',
      'expenses.delete',
      'database.backup'
    ]
    const missing = needed.filter((a) => !actions.has(a))
    eq(missing.join(', '), '', 'missing entries')
    ok(
      log.rows.filter((e) => e.tableName === 'bills').every((e) => e.username),
      'a bill entry has no user'
    )
  })

  section('15. Reports still agree after all the changes above')
  await reportsAgree(api, demo, 'at the end')

  await moreChecks(api, demo)

  const dash = await api.dashboard.get()
  console.log(
    `\nDashboard now: unpaid ${money(dash.totalUnpaid)}, overdue ${money(dash.overdueAmount)}, ` +
      `month sales ${money(dash.month.sales)}, month net profit ${money(dash.month.netProfit)}`
  )
  host.destroy()
}

// ---------- Production safeguards: backup with attachments, restore, lockout, idle, updates, logs, crashes ----------

async function moreChecks(api: BillWiseApi, demo: DemoIds): Promise<void> {
  const { suppliers, today } = demo
  const bill = (id: number) => api.bills.get({ id })
  const ownerId = (): number => getSessionUser()!.id
  const supplierNames = async (): Promise<string[]> =>
    (await api.suppliers.list({ includeInactive: true })).map((s) => s.name)
  const addSupplier = (name: string) => api.suppliers.save({ name, creditDays: 30 })
  await asOwner(api)

  section('16. Backups hold attachments, and restore puts everything back')
  const files = join(workDir, 'files')
  mkdirSync(files, { recursive: true })
  const scan = join(files, 'scan.pdf')
  const receipt = join(files, 'receipt.jpg')
  const logo = join(files, 'logo.png')
  writeFileSync(scan, `%PDF-1.4 bill scan ${'x'.repeat(5000)}`)
  writeFileSync(receipt, Buffer.concat([Buffer.from([0xff, 0xd8, 0xff]), Buffer.alloc(3000, 9)]))
  writeFileSync(
    logo,
    Buffer.concat([Buffer.from('\x89PNG\r\n\x1a\n', 'latin1'), Buffer.alloc(800, 4)])
  )
  const pick = async (path: string, kind: 'document' | 'image'): Promise<string> => {
    nextOpenDialog(path)
    return (await api.files.pick({ kind }))!.token
  }
  let billWithScan = 0
  let fullBackup = ''
  const stored: Record<string, string> = {}

  await check('a bill scan, a receipt and the logo are stored in the data folder', async () => {
    const b = await api.bills.save({
      supplierId: suppliers.cement,
      invoiceNo: 'E2E-SCAN-1',
      invoiceDate: today,
      receivedDate: today,
      dueDate: addDays(today, 30),
      subtotal: 1000,
      taxAmount: 0,
      total: 1000,
      attachmentToken: await pick(scan, 'document')
    })
    billWithScan = b.id
    const cats = await api.settings.categories()
    const e = await api.expenses.save({
      expenseDate: today,
      categoryId: cats[0].id,
      amount: 500,
      method: 'Cash',
      receiptToken: await pick(receipt, 'image')
    })
    const s = await api.settings.setLogo({ token: await pick(logo, 'image') })
    stored.scan = (await bill(b.id)).attachmentPath!
    stored.receipt = (await api.expenses.list({ from: today, to: today })).find(
      (x) => x.id === e.id
    )!.receiptPath!
    stored.logo = s.logoPath!
    for (const [k, p] of Object.entries(stored)) {
      ok(p && existsSync(join(workDir, p)), `${k} file not stored`)
    }
  })
  await check('a backup holds the database and every attachment, each checked', async () => {
    const info = (await api.backup.backupNow())!
    fullBackup = info.path
    const manifest = verifyBackupArchive(info.path)
    for (const [k, p] of Object.entries(stored)) {
      const m = manifest.files.find((f) => f.path === p)
      ok(m, `${k} (${p}) is not in the backup`)
      eq(m!.size, statSync(join(workDir, p)).size, `${k} size`)
    }
    const entries = readZipEntries(info.path)
    const scanEntry = entries.find((e) => e.name === stored.scan)!
    eq(
      readZipEntry(info.path, scanEntry).toString(),
      readFileSync(scan).toString(),
      'scan bytes in the backup'
    )
  })
  await check('two backups in the same second are both kept', async () => {
    const before = (await api.backup.status()).backups.length
    const a = (await api.backup.backupNow())!
    const b = (await api.backup.backupNow())!
    ok(a.path !== b.path, 'the second backup replaced the first')
    eq((await api.backup.status()).backups.length, before + 2, 'listed backups')
  })
  await check('a damaged backup is detected and refused, data unchanged', async () => {
    const damaged = join(workDir, 'damaged.zip')
    const bytes = readFileSync(fullBackup)
    const at = Math.floor(bytes.length / 3)
    bytes[at] ^= 0xff
    writeFileSync(damaged, bytes)
    await throwsWith(() => verifyBackupArchive(damaged), 'damaged')
    const names = await supplierNames()
    await throwsWith(() => restoreFromFile(damaged, ownerId()), 'damaged')
    eq((await supplierNames()).length, names.length, 'suppliers after refused restore')
  })
  await check('a backup that tries to write outside the data folder is refused', async () => {
    const evil = join(workDir, 'evil.zip')
    const body = Buffer.from('not allowed')
    const zip = new ZipWriter(evil)
    zip.add('../evil.txt', body, false)
    zip.add(
      'manifest.json',
      Buffer.from(
        JSON.stringify({
          app: 'BillWise',
          format: 1,
          appVersion: '1.0.0',
          schemaVersion: SCHEMA_VERSION,
          createdAt: new Date().toISOString(),
          files: [{ path: '../evil.txt', size: body.length, sha256: 'x' }]
        })
      ),
      true
    )
    zip.close()
    await throwsWith(() => restoreFromFile(evil, ownerId()), '')
    ok(!existsSync(join(workDir, '..', 'evil.txt')), 'file written outside the data folder')
  })
  await check('a file that is not a backup is refused', async () => {
    const junk = join(workDir, 'junk.db')
    writeFileSync(junk, 'this is not a database')
    await throwsWith(() => restoreFromFile(junk, ownerId()), '')
    eq((await api.auth.status()).needsSetup, false, 'app still has its data')
  })
  await check('restore brings back the data and the attachment files', async () => {
    await addSupplier('Added After Backup Ltd')
    rmSync(join(workDir, stored.scan))
    const res = await restoreFromFile(fullBackup, ownerId())
    eq(res.restored, true, 'restored')
    eq(res.missingFiles, 0, 'attachments missing after restore')
    ok(!(await supplierNames()).includes('Added After Backup Ltd'), 'newer data still there')
    eq(readFileSync(join(workDir, stored.scan)).toString(), readFileSync(scan).toString(), 'scan')
    ok(existsSync(join(workDir, stored.logo)), 'logo missing')
    eq((await bill(billWithScan)).attachmentPath, stored.scan, 'bill still points at its scan')
    const safety = readdirSafe(join(workDir, 'restore-safety-copies'))
    ok(
      safety.some((f) => f.endsWith('.zip')),
      'no safety copy of the data before restore'
    )
    ok(!existsSync(`${databasePath()}.before-restore`), 'old database left behind')
  })
  await check('if the files are in use, restore fails and the current data is kept', async () => {
    await addSupplier('Kept Through Failed Restore Ltd')
    // A second connection keeps the database file open, as antivirus or a sync tool might.
    const holder = new Database(databasePath())
    holder.prepare('SELECT COUNT(*) FROM suppliers').get()
    try {
      await throwsWith(() => restoreFromFile(fullBackup, ownerId()), 'current data was not changed')
    } finally {
      holder.close()
    }
    ok(
      (await supplierNames()).includes('Kept Through Failed Restore Ltd'),
      'data lost after a failed restore'
    )
    ok((await api.bills.list()).length > 0, 'the app cannot read its data')
    ok(!existsSync(`${databasePath()}.restoring`), 'staged restore file left behind')
  })
  await check('an older database-only (.db) backup can still be restored', async () => {
    const legacy = join(workDir, 'BillWise-backup-legacy.db')
    getSqlite().prepare('VACUUM INTO ?').run(legacy)
    await addSupplier('Added After Legacy Backup Ltd')
    const res = await restoreFromFile(legacy, ownerId())
    eq(res.restored, true, 'restored')
    ok(!(await supplierNames()).includes('Added After Legacy Backup Ltd'), 'newer data still there')
    ok(
      (await supplierNames()).includes('Kept Through Failed Restore Ltd'),
      'data from the backup missing'
    )
    ok(existsSync(join(workDir, stored.scan)), 'attachments removed by a database-only restore')
  })

  section('17. PIN lockout is stored, so a restart does not reset it')
  const attempt = (): { failures: number; lockedUntil: string | null } | undefined =>
    getSqlite()
      .prepare(
        'SELECT failures, locked_until AS lockedUntil FROM login_attempts WHERE username = ?'
      )
      .get('nimal') as { failures: number; lockedUntil: string | null } | undefined
  const unlockNow = (): void => {
    getSqlite()
      .prepare('UPDATE login_attempts SET locked_until = ? WHERE username = ?')
      .run(new Date(Date.now() - 1000).toISOString(), 'nimal')
  }
  await check('5 wrong PINs lock the name, even for the right PIN', async () => {
    await api.auth.logout()
    for (let i = 0; i < 5; i++) {
      await rejects(api.auth.login({ username: 'nimal', pin: '0000' }), 'UNAUTHENTICATED')
    }
    await rejects(api.auth.login(DEMO_LOGINS.staff), 'UNAUTHENTICATED', 'Too many wrong PINs')
  })
  await check('the lock is still there after BillWise restarts', async () => {
    closeDatabase()
    openDatabase()
    await rejects(api.auth.login(DEMO_LOGINS.staff), 'UNAUTHENTICATED', 'Too many wrong PINs')
    eq(attempt()?.failures, 5, 'failures after restart')
  })
  await check('each further wrong PIN doubles the wait', async () => {
    unlockNow()
    await rejects(api.auth.login({ username: 'nimal', pin: '0000' }), 'UNAUTHENTICATED', 'Wrong')
    const row = attempt()!
    eq(row.failures, 6, 'failures')
    const wait = Date.parse(row.lockedUntil!) - Date.now()
    ok(wait > 55_000 && wait <= 60_000, `wait should be about 60 s, was ${wait} ms`)
  })
  await check('after the wait, the right PIN signs in and clears the count', async () => {
    unlockNow()
    eq((await api.auth.login(DEMO_LOGINS.staff)).username, 'nimal', 'signed in')
    eq(attempt(), undefined, 'count not cleared')
    await asOwner(api)
    const failed = await api.audit.list({ limit: 1000 })
    ok(
      failed.rows.some((e) => e.action === 'login_failed'),
      'wrong PINs are not in the audit log'
    )
  })

  section('18. Signing out after inactivity')
  const settings = await api.settings.get()
  const setIdle = (idleMinutes: number) => api.settings.update({ ...settings, idleMinutes })
  const idleFor = (ms: number): void => setSessionUser(getSessionUser(), Date.now() - ms)
  await check('idle longer than the setting: signed out, and owner actions refused', async () => {
    await setIdle(1)
    idleFor(2 * 60_000)
    await rejects(api.reports.outstanding(), 'UNAUTHENTICATED', 'signed out after 1 minute')
    eq((await api.auth.status()).user, null, 'still signed in')
    await rejects(api.settings.update({ ...settings }), 'UNAUTHENTICATED')
  })
  await check('activity keeps the session open', async () => {
    await asOwner(api)
    idleFor(50_000)
    await api.auth.touch()
    idleFor(0)
    await pause(10)
    ok((await api.bills.list()).length > 0, 'signed out while active')
    idleFor(30_000)
    ok((await api.bills.list()).length > 0, 'signed out before the time was up')
  })
  await check('0 minutes never signs out', async () => {
    await setIdle(0)
    idleFor(10 * 60 * 60_000)
    ok((await api.bills.list()).length > 0, 'signed out although turned off')
    idleFor(0)
    await setIdle(15)
    eq((await api.settings.get()).idleMinutes, 15, 'setting saved')
  })

  section('19. Database updates')
  const migrateDir = join(workDir, 'migrate')
  mkdirSync(migrateDir, { recursive: true })
  const oldDatabase = (name: string): Database.Database => {
    const db = new Database(join(migrateDir, name))
    db.exec(MIGRATIONS[0])
    db.pragma('user_version = 1')
    return db
  }
  const tableExists = (db: Database.Database, name: string): boolean =>
    !!db.prepare("SELECT 1 FROM sqlite_master WHERE type = 'table' AND name = ?").get(name)
  await check('an older database is copied, checked, then updated', async () => {
    const db = oldDatabase('v1.db')
    try {
      const res = runMigrations(db, { backupFolder: join(migrateDir, 'copies') })
      eq(res.from, 1, 'from')
      eq(res.to, SCHEMA_VERSION, 'to')
      ok(res.backupPath && existsSync(res.backupPath), 'no copy made before the update')
      const copy = new Database(res.backupPath!, { readonly: true })
      eq(copy.pragma('user_version', { simple: true }), 1, 'copy version')
      copy.close()
      eq(db.pragma('user_version', { simple: true }), SCHEMA_VERSION, 'version after update')
      ok(tableExists(db, 'login_attempts'), 'new table missing')
    } finally {
      db.close()
    }
  })
  await check('a failing update changes nothing and says where the copy is', async () => {
    const db = oldDatabase('v1-fail.db')
    try {
      const msg = await throwsWith(
        () =>
          runMigrations(db, {
            migrations: [MIGRATIONS[0], 'CREATE TABLE step_two (x);', 'THIS IS NOT SQL'],
            backupFolder: join(migrateDir, 'copies')
          }),
        'Nothing was changed'
      )
      ok(msg.includes('A copy made before the update is at'), 'error does not name the copy')
      eq(db.pragma('user_version', { simple: true }), 1, 'version')
      ok(!tableExists(db, 'step_two'), 'half of the update was kept')
    } finally {
      db.close()
    }
  })
  await check('no safety copy, no update', async () => {
    const db = oldDatabase('v1-nocopy.db')
    const notAFolder = join(migrateDir, 'file-not-folder')
    writeFileSync(notAFolder, 'x')
    try {
      await throwsWith(
        () => runMigrations(db, { backupFolder: notAFolder }),
        'could not make a safety copy'
      )
      eq(db.pragma('user_version', { simple: true }), 1, 'version')
    } finally {
      db.close()
    }
  })
  await check('a database from a newer BillWise is refused', async () => {
    const db = new Database(join(migrateDir, 'newer.db'))
    db.pragma('user_version = 99')
    try {
      await throwsWith(() => runMigrations(db), 'newer version')
    } finally {
      db.close()
    }
  })
  await check('BillWise opens an older database file and updates it', async () => {
    const path = join(migrateDir, 'app-open.db')
    oldDatabase('app-open.db').close()
    const live = databasePath()
    closeDatabase()
    try {
      const db = openDatabase(path)
      eq(db.pragma('user_version', { simple: true }), SCHEMA_VERSION, 'version')
      const copies = readdirSafe(join(workDir, 'pre-update-backups'))
      ok(
        copies.some((f) => f.startsWith('billwise-schema1-')),
        'no pre-update copy'
      )
    } finally {
      closeDatabase()
      openDatabase(live)
    }
    ok((await api.bills.list()).length > 0, 'live data not reopened')
  })

  section('20. Log file')
  await check('the log records sign-in failures, backups and restores', async () => {
    const text = logText()
    for (const line of ['Wrong PIN at sign-in', 'Backup restored', 'Signed out after inactivity']) {
      ok(text.includes(line), `log has no "${line}"`)
    }
  })
  await check('the log never holds a PIN', async () => {
    const text = logText()
    ok(!/pin[a-z]*"\s*:\s*"(?!\[redacted\])/i.test(text), 'a PIN value is in the log')
    for (const pin of [DEMO_LOGINS.owner.pin, '444444']) {
      ok(!text.includes(`"${pin}"`), `PIN ${pin} is in the log`)
    }
  })

  section('21. Screen errors and crashes')
  const win = new BrowserWindow({
    show: false,
    webPreferences: { preload: PRELOAD_PATH, contextIsolation: true, sandbox: true }
  })
  hardenWindow(win)
  watchRenderer(win)
  try {
    await check('the screen loads with the secure settings', async () => {
      const loaded = waitFor(win.webContents, 'did-finish-load')
      void loadRenderer(win)
      await loaded
      eq(
        await win.webContents.executeJavaScript('typeof require + "," + typeof process'),
        'undefined,undefined',
        'Node reachable from the screen'
      )
    })
    await check('screen errors are written to the log', async () => {
      await win.webContents.executeJavaScript(
        `setTimeout(() => { throw new Error('E2E uncaught screen error') }, 0);
         Promise.reject(new Error('E2E unhandled screen rejection')); true`
      )
      await pause(1500)
      const text = logText()
      ok(
        text.includes('[renderer] Screen error (error): ') &&
          text.includes('E2E uncaught screen error'),
        'thrown error not logged'
      )
      ok(text.includes('E2E unhandled screen rejection'), 'rejected promise not logged')
    })
    await check('a crashed screen reloads by itself, twice a minute at most', async () => {
      for (let i = 0; i < 2; i++) {
        const back = waitFor(win.webContents, 'did-finish-load')
        win.webContents.forcefullyCrashRenderer()
        await back
      }
      ok(logText().includes('Reloading the screen after a crash'), 'crash not logged')
    })
    await check('a third crash asks the user instead of looping', async () => {
      let asked = 0
      dialog.showMessageBox = (async () => {
        asked++
        return { response: 0, checkboxChecked: false }
      }) as unknown as typeof dialog.showMessageBox
      const back = waitFor(win.webContents, 'did-finish-load')
      win.webContents.forcefullyCrashRenderer()
      await back
      eq(asked, 1, 'times the user was asked')
    })
  } finally {
    win.destroy()
  }
}

function readdirSafe(folder: string): string[] {
  return existsSync(folder) ? readdirSync(folder) : []
}

app
  .whenReady()
  .then(run)
  .catch((err) => {
    failures.push(`Test run stopped: ${err instanceof Error ? err.stack : String(err)}`)
  })
  .finally(() => {
    closeDatabase()
    console.log(`\nThis run's database and PDFs: ${workDir}`)
    console.log(`\n${passed} passed, ${failures.length} failed`)
    if (failures.length) {
      console.log('\nFailures:')
      for (const f of failures) console.log(`  - ${f}`)
    }
    app.exit(failures.length ? 1 : 0)
  })
