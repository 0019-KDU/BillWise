import Database from 'better-sqlite3'
import { app, BrowserWindow, dialog, type WebContents } from 'electron'
import {
  existsSync,
  mkdirSync,
  readdirSync,
  renameSync,
  statSync,
  unlinkSync,
  copyFileSync
} from 'fs'
import { basename, join } from 'path'
import { closeDatabase, databasePath, getSqlite } from '../db/client'
import { SCHEMA_VERSION } from '../db/migrations'
import { AppError } from '../errors'
import { audit } from './audit'
import { backupFolder, getSettings, setSetting } from './settings'
import { AUTO_BACKUP_KEEP } from '../../shared/constants'
import { todayIso } from '../../shared/dates'
import type { BackupInfo } from '../../shared/types'
import type { BackupStatus } from '../../shared/api'

/**
 * Backups use SQLite's online backup API (never a plain file copy) and are
 * written to a `.partial` file that is renamed only when complete, so a backup
 * is never half-written.
 */

const MANUAL_RE = /^BillWise-backup-.*\.db$/
const AUTO_PREFIX = 'BillWise-autobackup-'

function info(path: string): BackupInfo {
  const st = statSync(path)
  return { fileName: basename(path), path, size: st.size, modifiedAt: st.mtime.toISOString() }
}

async function safeBackup(destination: string): Promise<BackupInfo> {
  const partial = `${destination}.partial`
  if (existsSync(partial)) unlinkSync(partial)
  await getSqlite().backup(partial)
  if (existsSync(destination)) unlinkSync(destination)
  renameSync(partial, destination)
  return info(destination)
}

function ensureFolder(folder: string): void {
  try {
    mkdirSync(folder, { recursive: true })
  } catch {
    throw new AppError('BUSINESS_RULE', `Cannot open the backup folder: ${folder}`)
  }
}

export function listBackups(folder = backupFolder()): BackupInfo[] {
  if (!existsSync(folder)) return []
  return readdirSync(folder)
    .filter((f) => MANUAL_RE.test(f) || f.startsWith(AUTO_PREFIX))
    .filter((f) => f.endsWith('.db'))
    .map((f) => info(join(folder, f)))
    .sort((a, b) => b.modifiedAt.localeCompare(a.modifiedAt))
}

export function backupStatus(): BackupStatus {
  const settings = getSettings()
  const folder = backupFolder()
  return {
    databasePath: databasePath(),
    folder,
    autoBackup: settings.autoBackup,
    backups: listBackups(folder).slice(0, 50)
  }
}

export async function chooseBackupFolder(
  sender: WebContents,
  userId: number
): Promise<string | null> {
  const win = BrowserWindow.fromWebContents(sender)
  const options: Electron.OpenDialogOptions = {
    title: 'Choose the backup folder (USB drive or a Google Drive synced folder)',
    defaultPath: backupFolder(),
    properties: ['openDirectory', 'createDirectory']
  }
  const res = win ? await dialog.showOpenDialog(win, options) : await dialog.showOpenDialog(options)
  if (res.canceled || !res.filePaths[0]) return null
  setSetting('backupFolder', res.filePaths[0], userId)
  audit(userId, 'update', 'settings', null, null, { backupFolder: res.filePaths[0] })
  return res.filePaths[0]
}

/** One-click manual backup: `BillWise-backup-YYYY-MM-DD.db` in the backup folder. */
export async function backupNow(userId: number): Promise<BackupInfo> {
  const folder = backupFolder()
  ensureFolder(folder)
  const result = await safeBackup(join(folder, `BillWise-backup-${todayIso()}.db`))
  audit(userId, 'backup', 'database', null, null, { path: result.path })
  return result
}

/** On app close: copy to the backup folder and keep only the newest 30 automatic copies. */
export async function runAutoBackup(): Promise<void> {
  const settings = getSettings()
  if (!settings.autoBackup) return
  const folder = backupFolder()
  ensureFolder(folder)
  const stamp = new Date().toISOString().replace(/[:T]/g, '-').slice(0, 19)
  await safeBackup(join(folder, `${AUTO_PREFIX}${stamp}.db`))
  const autos = readdirSync(folder)
    .filter((f) => f.startsWith(AUTO_PREFIX) && f.endsWith('.db'))
    .sort()
    .reverse()
  for (const old of autos.slice(AUTO_BACKUP_KEEP)) {
    try {
      unlinkSync(join(folder, old))
    } catch {
      // ignore: will retry next close
    }
  }
}

function validateBackupFile(path: string): void {
  let check: Database.Database | null = null
  try {
    check = new Database(path, { readonly: true, fileMustExist: true })
    const integrity = check.pragma('integrity_check', { simple: true })
    if (integrity !== 'ok') throw new AppError('VALIDATION', 'This backup file is damaged.')
    const version = check.pragma('user_version', { simple: true }) as number
    if (version < 1) throw new AppError('VALIDATION', 'This is not a BillWise backup file.')
    if (version > SCHEMA_VERSION)
      throw new AppError('VALIDATION', 'This backup was made by a newer version of BillWise.')
    const tables = check
      .prepare(`SELECT name FROM sqlite_master WHERE type = 'table'`)
      .all()
      .map((r) => (r as { name: string }).name)
    for (const t of ['users', 'suppliers', 'bills', 'payments', 'daily_sales', 'expenses']) {
      if (!tables.includes(t))
        throw new AppError('VALIDATION', 'This is not a BillWise backup file.')
    }
  } catch (err) {
    if (err instanceof AppError) throw err
    throw new AppError('VALIDATION', 'This file could not be read as a BillWise backup.')
  } finally {
    check?.close()
  }
}

/**
 * Restore: pick a backup, check it, save a copy of the current database,
 * then replace it and restart the app.
 */
export async function restoreFromBackup(
  sender: WebContents,
  userId: number
): Promise<{ restored: boolean }> {
  const win = BrowserWindow.fromWebContents(sender)
  const options: Electron.OpenDialogOptions = {
    title: 'Choose a BillWise backup to restore',
    defaultPath: backupFolder(),
    properties: ['openFile'],
    filters: [{ name: 'BillWise backup', extensions: ['db'] }]
  }
  const res = win ? await dialog.showOpenDialog(win, options) : await dialog.showOpenDialog(options)
  if (res.canceled || !res.filePaths[0]) return { restored: false }
  const source = res.filePaths[0]
  if (source === databasePath())
    throw new AppError('VALIDATION', 'Choose a backup file, not the live database.')

  validateBackupFile(source)

  const safetyDir = join(app.getPath('userData'), 'restore-safety-copies')
  mkdirSync(safetyDir, { recursive: true })
  const stamp = new Date().toISOString().replace(/[:T]/g, '-').slice(0, 19)
  await safeBackup(join(safetyDir, `billwise-before-restore-${stamp}.db`))
  audit(userId, 'restore', 'database', null, null, { from: source })

  const target = databasePath()
  const staged = `${target}.restoring`
  copyFileSync(source, staged)
  closeDatabase()
  for (const suffix of ['-wal', '-shm']) {
    if (existsSync(target + suffix)) unlinkSync(target + suffix)
  }
  renameSync(staged, target)

  setTimeout(() => {
    app.relaunch()
    app.exit(0)
  }, 500)
  return { restored: true }
}
