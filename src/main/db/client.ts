import Database from 'better-sqlite3'
import { app } from 'electron'
import { join } from 'path'
import { log } from '../logger'
import { runMigrations } from './migrations'

let sqlite: Database.Database | null = null

/** `%APPDATA%\BillWise\billwise.db` on Windows. */
export function databasePath(): string {
  return join(app.getPath('userData'), 'billwise.db')
}

/** Copies made automatically before a database update, newest 5 kept. */
export function preUpdateBackupFolder(): string {
  return join(app.getPath('userData'), 'pre-update-backups')
}

export function openDatabase(path = databasePath()): Database.Database {
  if (sqlite) return sqlite
  const db = new Database(path)
  try {
    db.pragma('journal_mode = WAL')
    db.pragma('foreign_keys = ON')
    db.pragma('busy_timeout = 5000')
    db.pragma('synchronous = NORMAL')
    const result = runMigrations(db, { backupFolder: preUpdateBackupFolder() })
    if (result.from !== result.to) {
      log.info('Database updated', {
        from: result.from,
        to: result.to,
        safetyCopy: result.backupPath
      })
    }
  } catch (err) {
    db.close()
    throw err
  }
  sqlite = db
  return db
}

export function isDatabaseOpen(): boolean {
  return sqlite !== null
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
}

/** Run work in one SQLite transaction: if anything throws, nothing is saved. */
export function inTransaction<T>(work: () => T): T {
  return getSqlite().transaction(work)()
}
