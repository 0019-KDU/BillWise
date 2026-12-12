import { app } from 'electron'
import { existsSync, readFileSync } from 'fs'
import { extname, join } from 'path'
import { getSqlite } from '../db/client'
import { AppError, notFound, rule } from '../errors'
import { audit } from './audit'
import {
  DEFAULT_EXPENSE_PAYMENT_METHODS,
  DEFAULT_IDLE_MINUTES,
  DEFAULT_REMINDER_DAYS
} from '../../shared/constants'
import type { AppSettings, ExpenseCategory, TaxRate } from '../../shared/types'
import type { CategoryInput, SettingsInput, TaxRateInput } from '../../shared/schemas'

// ---------- Key/value settings ----------

type SettingKey = keyof AppSettings

export function defaultBackupFolder(): string {
  return join(app.getPath('documents'), 'BillWise Backups')
}

const DEFAULTS: AppSettings = {
  shopName: '',
  shopAddress: '',
  shopPhone: '',
  shopTaxRegNo: '',
  logoPath: null,
  currency: 'LKR',
  decimals: 2,
  reminderDays: DEFAULT_REMINDER_DAYS,
  salesTaxInclusive: true,
  expensePaymentMethods: DEFAULT_EXPENSE_PAYMENT_METHODS,
  backupFolder: null,
  autoBackup: true,
  idleMinutes: DEFAULT_IDLE_MINUTES
}

export function getSettings(): AppSettings {
  const rows = getSqlite().prepare('SELECT key, value FROM settings').all() as Array<{
    key: string
    value: string
  }>
  const out: AppSettings = { ...DEFAULTS }
  for (const row of rows) {
    if (row.key in DEFAULTS) {
      try {
        ;(out as unknown as Record<string, unknown>)[row.key] = JSON.parse(row.value)
      } catch {
        // ignore a corrupt value and keep the default
      }
    }
  }
  return out
}

export function setSetting<K extends SettingKey>(
  key: K,
  value: AppSettings[K],
  userId: number | null
): void {
  getSqlite()
    .prepare(
      `INSERT INTO settings (key, value, created_by) VALUES (?, ?, ?)
       ON CONFLICT(key) DO UPDATE SET value = excluded.value`
    )
    .run(key, JSON.stringify(value), userId)
}

export function updateSettings(input: SettingsInput, userId: number): AppSettings {
  const before = getSettings()
  const tx = getSqlite().transaction(() => {
    for (const [key, value] of Object.entries(input)) {
      setSetting(key as SettingKey, value as never, userId)
    }
    audit(userId, 'update', 'settings', null, before, input)
  })
  tx()
  return getSettings()
}

export function backupFolder(): string {
  return getSettings().backupFolder ?? defaultBackupFolder()
}

export function logoDataUrl(): string | null {
  const { logoPath } = getSettings()
  if (!logoPath) return null
  const full = join(app.getPath('userData'), logoPath)
  if (!existsSync(full)) return null
  const ext = extname(full).slice(1).toLowerCase()
  const mime =
    ext === 'jpg' || ext === 'jpeg'
      ? 'image/jpeg'
      : ext === 'svg'
        ? 'image/svg+xml'
        : `image/${ext}`
  return `data:${mime};base64,${readFileSync(full).toString('base64')}`
}

// ---------- Tax rates ----------

const TAX_COLUMNS = `id, name, rate_percent AS ratePercent, effective_from AS effectiveFrom,
  created_at AS createdAt, updated_at AS updatedAt, created_by AS createdBy`

export function listTaxRates(): TaxRate[] {
  return getSqlite()
    .prepare(`SELECT ${TAX_COLUMNS} FROM tax_rates ORDER BY effective_from DESC`)
    .all() as TaxRate[]
}

/** The tax rate in force on a date: the latest one that started on or before it. */
export function taxRateOn(date: string): TaxRate | null {
  return (
    (getSqlite()
      .prepare(
        `SELECT ${TAX_COLUMNS} FROM tax_rates WHERE effective_from <= ? ORDER BY effective_from DESC LIMIT 1`
      )
      .get(date) as TaxRate | undefined) ?? null
  )
}

function getTaxRate(id: number): TaxRate {
  const row = getSqlite().prepare(`SELECT ${TAX_COLUMNS} FROM tax_rates WHERE id = ?`).get(id) as
    TaxRate | undefined
  if (!row) throw notFound('Tax rate')
  return row
}

export function saveTaxRate(input: TaxRateInput, userId: number): TaxRate {
  const db = getSqlite()
  return db.transaction(() => {
    if (input.id) {
      const before = getTaxRate(input.id)
      db.prepare(
        'UPDATE tax_rates SET name = ?, rate_percent = ?, effective_from = ? WHERE id = ?'
      ).run(input.name, input.ratePercent, input.effectiveFrom, input.id)
      const after = getTaxRate(input.id)
      audit(userId, 'update', 'tax_rates', input.id, before, after)
      return after
    }
    const info = db
      .prepare(
        'INSERT INTO tax_rates (name, rate_percent, effective_from, created_by) VALUES (?, ?, ?, ?)'
      )
      .run(input.name, input.ratePercent, input.effectiveFrom, userId)
    const created = getTaxRate(Number(info.lastInsertRowid))
    audit(userId, 'create', 'tax_rates', created.id, null, created)
    return created
  })()
}

export function deleteTaxRate(id: number, userId: number): void {
  const db = getSqlite()
  db.transaction(() => {
    const before = getTaxRate(id)
    db.prepare('DELETE FROM tax_rates WHERE id = ?').run(id)
    audit(userId, 'delete', 'tax_rates', id, before, null)
  })()
}

// ---------- Expense categories ----------

const CAT_COLUMNS = `id, name, is_active AS isActive, created_at AS createdAt,
  updated_at AS updatedAt, created_by AS createdBy`

const mapCategory = (r: ExpenseCategory): ExpenseCategory => ({
  ...r,
  isActive: Boolean(r.isActive)
})

export function listCategories(includeInactive = false): ExpenseCategory[] {
  const rows = getSqlite()
    .prepare(
      `SELECT ${CAT_COLUMNS} FROM expense_categories ${includeInactive ? '' : 'WHERE is_active = 1'}
       ORDER BY name COLLATE NOCASE`
    )
    .all() as ExpenseCategory[]
  return rows.map(mapCategory)
}

function getCategory(id: number): ExpenseCategory {
  const row = getSqlite()
    .prepare(`SELECT ${CAT_COLUMNS} FROM expense_categories WHERE id = ?`)
    .get(id) as ExpenseCategory | undefined
  if (!row) throw notFound('Expense category')
  return mapCategory(row)
}

export function saveCategory(input: CategoryInput, userId: number): ExpenseCategory {
  const db = getSqlite()
  return db.transaction(() => {
    if (input.id) {
      const before = getCategory(input.id)
      db.prepare('UPDATE expense_categories SET name = ?, is_active = ? WHERE id = ?').run(
        input.name,
        input.isActive === undefined ? (before.isActive ? 1 : 0) : input.isActive ? 1 : 0,
        input.id
      )
      const after = getCategory(input.id)
      audit(userId, 'update', 'expense_categories', input.id, before, after)
      return after
    }
    const info = db
      .prepare('INSERT INTO expense_categories (name, created_by) VALUES (?, ?)')
      .run(input.name, userId)
    const created = getCategory(Number(info.lastInsertRowid))
    audit(userId, 'create', 'expense_categories', created.id, null, created)
    return created
  })()
}

export function assertCategoryUsable(id: number): void {
  const cat = getCategory(id)
  if (!cat.isActive)
    throw new AppError('BUSINESS_RULE', 'This expense category is turned off.', 'categoryId')
}

export function assertPaymentMethodAllowed(method: string): void {
  const methods = getSettings().expensePaymentMethods
  if (!methods.some((m) => m.toLowerCase() === method.toLowerCase())) {
    throw rule('Pick a payment method from the list in Settings.', 'method')
  }
}
