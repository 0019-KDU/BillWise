import Database from 'better-sqlite3'
import { drizzle, type BetterSQLite3Database } from 'drizzle-orm/better-sqlite3'
import { app } from 'electron'
import { join } from 'path'
import { runMigrations } from './migrations'
import * as schema from './schema'

export type Db = BetterSQLite3Database<typeof schema>

let sqlite: Database.Database | null = null
let db: Db | null = null

/** `%APPDATA%\BillWise\billwise.db` on Windows. */
export function databasePath(): string {
  return join(app.getPath('userData'), 'billwise.db')
}

export function openDatabase(path = databasePath()): Db {
  if (db) return db
  sqlite = new Database(path)
  sqlite.pragma('journal_mode = WAL')
  sqlite.pragma('foreign_keys = ON')
  sqlite.pragma('busy_timeout = 5000')
  sqlite.pragma('synchronous = NORMAL')
  runMigrations(sqlite)
  db = drizzle(sqlite, { schema })
  return db
}

export function getDb(): Db {
  if (!db) throw new Error('Database is not open')
  return db
}

export function getSqlite(): Database.Database {
  if (!sqlite) throw new Error('Database is not open')
  return sqlite
}

export function closeDatabase(): void {
  if (sqlite) {
    try {
      sqlite.pragma('wal_checkpoint(TRUNCATE)')
    } catch {
      // ignore: closing anyway
    }
    sqlite.close()
  }
  sqlite = null
  db = null
}

/** Run work in one SQLite transaction: if anything throws, nothing is saved. */
export function inTransaction<T>(work: () => T): T {
  return getSqlite().transaction(work)()
}
