import Database from 'better-sqlite3'
import { existsSync, mkdirSync, readdirSync, unlinkSync } from 'fs'
import { join } from 'path'
import { DEFAULT_EXPENSE_CATEGORIES } from '../../shared/constants'

/**
 * Schema migrations, applied in order. The database's `PRAGMA user_version`
 * records how many have run. Never edit a migration that has shipped: add a new one.
 */

const NOW = `(strftime('%Y-%m-%dT%H:%M:%fZ', 'now'))`
const META = `
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  created_at TEXT NOT NULL DEFAULT ${NOW},
  updated_at TEXT NOT NULL DEFAULT ${NOW},
  created_by INTEGER REFERENCES users(id)`

const TABLES_WITH_UPDATED_AT = [
  'users',
  'settings',
  'suppliers',
  'bills',
  'cheques',
  'payments',
  'daily_sales',
  'expense_categories',
  'expenses',
  'tax_rates'
]

const updatedAtTriggers = TABLES_WITH_UPDATED_AT.map(
  (t) => `
CREATE TRIGGER trg_${t}_updated_at AFTER UPDATE ON ${t}
FOR EACH ROW WHEN NEW.updated_at = OLD.updated_at
BEGIN
  UPDATE ${t} SET updated_at = ${NOW} WHERE id = NEW.id;
END;`
).join('\n')

const quote = (s: string): string => `'${s.replace(/'/g, "''")}'`

const v1 = `
CREATE TABLE users (${META},
  username TEXT NOT NULL COLLATE NOCASE UNIQUE,
  pin_hash TEXT NOT NULL,
  role TEXT NOT NULL CHECK (role IN ('owner', 'staff')),
  is_active INTEGER NOT NULL DEFAULT 1
);

CREATE TABLE settings (${META},
  key TEXT NOT NULL UNIQUE,
  value TEXT NOT NULL
);

CREATE TABLE suppliers (${META},
  name TEXT NOT NULL,
  contact_person TEXT,
  phone TEXT,
  email TEXT,
  address TEXT,
  tax_reg_no TEXT,
  credit_days INTEGER NOT NULL DEFAULT 30 CHECK (credit_days >= 0),
  is_active INTEGER NOT NULL DEFAULT 1
);
CREATE INDEX ix_suppliers_name ON suppliers (name COLLATE NOCASE);

CREATE TABLE bills (${META},
  supplier_id INTEGER NOT NULL REFERENCES suppliers(id),
  invoice_no TEXT NOT NULL,
  invoice_date TEXT NOT NULL,
  received_date TEXT NOT NULL,
  due_date TEXT NOT NULL,
  subtotal INTEGER NOT NULL CHECK (subtotal >= 0),
  tax_amount INTEGER NOT NULL DEFAULT 0 CHECK (tax_amount >= 0),
  total INTEGER NOT NULL CHECK (total >= 0),
  status TEXT NOT NULL DEFAULT 'unpaid' CHECK (status IN ('unpaid', 'partly_paid', 'paid')),
  attachment_path TEXT,
  notes TEXT,
  is_void INTEGER NOT NULL DEFAULT 0,
  void_reason TEXT,
  voided_at TEXT,
  voided_by INTEGER REFERENCES users(id),
  CHECK (total = subtotal + tax_amount),
  CHECK (due_date >= invoice_date),
  CHECK (received_date >= invoice_date)
);
-- The same supplier cannot have two live bills with the same invoice number.
CREATE UNIQUE INDEX ux_bills_supplier_invoice ON bills (supplier_id, invoice_no COLLATE NOCASE) WHERE is_void = 0;
CREATE INDEX ix_bills_due_date ON bills (due_date);
CREATE INDEX ix_bills_invoice_date ON bills (invoice_date);

CREATE TABLE cheques (${META},
  direction TEXT NOT NULL CHECK (direction IN ('received', 'issued')),
  party_name TEXT NOT NULL,
  supplier_id INTEGER REFERENCES suppliers(id),
  cheque_no TEXT NOT NULL,
  bank TEXT NOT NULL,
  branch TEXT,
  cheque_date TEXT NOT NULL,
  amount INTEGER NOT NULL CHECK (amount > 0),
  status TEXT NOT NULL DEFAULT 'pending'
    CHECK (status IN ('pending', 'deposited', 'cleared', 'bounced', 'cancelled')),
  received_date TEXT,
  deposited_date TEXT,
  cleared_date TEXT,
  bounced_date TEXT,
  cancelled_date TEXT,
  bounce_reason TEXT,
  notes TEXT,
  CHECK (direction = 'received' OR status <> 'deposited')
);
-- Cheque numbers are unique per bank and direction.
CREATE UNIQUE INDEX ux_cheques_number ON cheques (direction, bank COLLATE NOCASE, cheque_no);
CREATE INDEX ix_cheques_date ON cheques (cheque_date);

CREATE TABLE payments (${META},
  bill_id INTEGER NOT NULL REFERENCES bills(id),
  payment_date TEXT NOT NULL,
  amount INTEGER NOT NULL CHECK (amount > 0),
  method TEXT NOT NULL CHECK (method IN ('cash', 'bank_transfer', 'cheque')),
  reference_no TEXT,
  cheque_id INTEGER REFERENCES cheques(id),
  notes TEXT,
  is_reversed INTEGER NOT NULL DEFAULT 0,
  reversed_at TEXT,
  reversed_by INTEGER REFERENCES users(id),
  reverse_reason TEXT
);
CREATE INDEX ix_payments_bill ON payments (bill_id);
CREATE INDEX ix_payments_date ON payments (payment_date);
CREATE UNIQUE INDEX ux_payments_cheque ON payments (cheque_id) WHERE cheque_id IS NOT NULL;

CREATE TABLE daily_sales (${META},
  sale_date TEXT NOT NULL UNIQUE,
  cash INTEGER NOT NULL DEFAULT 0 CHECK (cash >= 0),
  card INTEGER NOT NULL DEFAULT 0 CHECK (card >= 0),
  bank_transfer INTEGER NOT NULL DEFAULT 0 CHECK (bank_transfer >= 0),
  cheque INTEGER NOT NULL DEFAULT 0 CHECK (cheque >= 0),
  credit INTEGER NOT NULL DEFAULT 0 CHECK (credit >= 0),
  total INTEGER NOT NULL DEFAULT 0,
  tax_amount INTEGER NOT NULL DEFAULT 0 CHECK (tax_amount >= 0),
  bill_count INTEGER,
  notes TEXT,
  is_locked INTEGER NOT NULL DEFAULT 0,
  locked_at TEXT,
  locked_by INTEGER REFERENCES users(id),
  CHECK (total = cash + card + bank_transfer + cheque + credit)
);

CREATE TABLE expense_categories (${META},
  name TEXT NOT NULL COLLATE NOCASE UNIQUE,
  is_active INTEGER NOT NULL DEFAULT 1
);

CREATE TABLE expenses (${META},
  expense_date TEXT NOT NULL,
  category_id INTEGER NOT NULL REFERENCES expense_categories(id),
  amount INTEGER NOT NULL CHECK (amount > 0),
  method TEXT NOT NULL,
  description TEXT,
  receipt_path TEXT
);
CREATE INDEX ix_expenses_date ON expenses (expense_date);

CREATE TABLE tax_rates (${META},
  name TEXT NOT NULL,
  rate_percent REAL NOT NULL CHECK (rate_percent >= 0 AND rate_percent <= 100),
  effective_from TEXT NOT NULL UNIQUE
);

CREATE TABLE audit_log (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  user_id INTEGER REFERENCES users(id),
  action TEXT NOT NULL,
  table_name TEXT NOT NULL,
  record_id INTEGER,
  old_value TEXT,
  new_value TEXT,
  created_at TEXT NOT NULL DEFAULT ${NOW}
);
CREATE INDEX ix_audit_created ON audit_log (created_at);
CREATE INDEX ix_audit_record ON audit_log (table_name, record_id);

-- Bills with their paid amount, balance and calculated status.
-- Status is never typed: Void, Paid (balance 0), Partly paid, Overdue (unpaid and past due), else Unpaid.
CREATE VIEW v_bills AS
SELECT
  b.*,
  s.name AS supplier_name,
  COALESCE(p.paid, 0) AS paid_amount,
  b.total - COALESCE(p.paid, 0) AS balance,
  CASE
    WHEN b.is_void = 1 THEN 'void'
    WHEN b.total - COALESCE(p.paid, 0) <= 0 THEN 'paid'
    WHEN COALESCE(p.paid, 0) > 0 THEN 'partly_paid'
    WHEN b.due_date < date('now', 'localtime') THEN 'overdue'
    ELSE 'unpaid'
  END AS computed_status,
  CASE
    WHEN b.is_void = 0 AND b.total - COALESCE(p.paid, 0) > 0 AND b.due_date < date('now', 'localtime')
    THEN 1 ELSE 0
  END AS is_overdue
FROM bills b
JOIN suppliers s ON s.id = b.supplier_id
LEFT JOIN (
  SELECT bill_id, SUM(amount) AS paid FROM payments WHERE is_reversed = 0 GROUP BY bill_id
) p ON p.bill_id = b.id;

${updatedAtTriggers}

INSERT INTO expense_categories (name) VALUES ${DEFAULT_EXPENSE_CATEGORIES.map((c) => `(${quote(c)})`).join(', ')};
`

/** v2: failed sign-in attempts, kept in the database so restarting the app does not reset a lockout. */
const v2 = `
CREATE TABLE login_attempts (
  username TEXT PRIMARY KEY COLLATE NOCASE,
  failures INTEGER NOT NULL DEFAULT 0,
  locked_until TEXT,
  last_failed_at TEXT NOT NULL
);
`

export const MIGRATIONS: string[] = [v1, v2]

export const SCHEMA_VERSION = MIGRATIONS.length

const PRE_UPDATE_KEEP = 5

export interface MigrationResult {
  from: number
  to: number
  /** Copy of the database made before the update, when there was one to make. */
  backupPath: string | null
}

/**
 * Copy the database before changing its structure, then check the copy. Throws, and so
 * stops the update, if the copy cannot be made or is not sound.
 */
export function backupBeforeMigration(
  sqlite: Database.Database,
  folder: string,
  fromVersion: number
): string {
  const stamp = new Date().toISOString().replace(/[:T]/g, '-').slice(0, 19)
  const base = join(folder, `billwise-schema${fromVersion}-before-update-${stamp}`)
  let target = `${base}.db`
  for (let n = 2; existsSync(target); n++) target = `${base}-${n}.db`
  try {
    mkdirSync(folder, { recursive: true })
    // VACUUM INTO writes a complete, consistent copy in one step, even in WAL mode.
    sqlite.prepare('VACUUM INTO ?').run(target)
    const copy = new Database(target, { readonly: true, fileMustExist: true })
    try {
      if (copy.pragma('integrity_check', { simple: true }) !== 'ok')
        throw new Error('the copy is damaged')
      if (copy.pragma('user_version', { simple: true }) !== fromVersion)
        throw new Error('the copy has the wrong version')
    } finally {
      copy.close()
    }
  } catch (err) {
    if (existsSync(target)) unlinkSync(target)
    throw new Error(
      `BillWise could not make a safety copy before updating the database (${(err as Error).message}). Nothing was changed.`
    )
  }
  const old = readdirSync(folder)
    .filter((f) => f.startsWith('billwise-schema') && f.endsWith('.db'))
    .sort()
    .reverse()
  for (const f of old.slice(PRE_UPDATE_KEEP)) {
    try {
      unlinkSync(join(folder, f))
    } catch {
      // keep it; tried again next update
    }
  }
  return target
}

/**
 * Bring the database up to date. A database that already holds data is copied to
 * `backupFolder` first. All pending migrations run in one transaction: if any fails,
 * the database is left exactly as it was and the error says where the copy is.
 */
export function runMigrations(
  sqlite: Database.Database,
  options: { migrations?: string[]; backupFolder?: string } = {}
): MigrationResult {
  const migrations = options.migrations ?? MIGRATIONS
  const current = sqlite.pragma('user_version', { simple: true }) as number
  if (current > migrations.length) {
    throw new Error(
      `This database was created by a newer version of BillWise (schema ${current}). Please update the app.`
    )
  }
  if (current === migrations.length) return { from: current, to: current, backupPath: null }

  const backupPath =
    current > 0 && options.backupFolder
      ? backupBeforeMigration(sqlite, options.backupFolder, current)
      : null
  try {
    sqlite.transaction(() => {
      for (let i = current; i < migrations.length; i++) sqlite.exec(migrations[i])
      sqlite.pragma(`user_version = ${migrations.length}`)
    })()
  } catch (err) {
    const where = backupPath ? ` A copy made before the update is at ${backupPath}.` : ''
    throw new Error(
      `Updating the database from version ${current} to ${migrations.length} failed: ${(err as Error).message}. Nothing was changed.${where}`
    )
  }
  return { from: current, to: migrations.length, backupPath }
}
