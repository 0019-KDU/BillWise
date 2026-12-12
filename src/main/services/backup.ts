import Database from 'better-sqlite3'
import { app, BrowserWindow, dialog, type WebContents } from 'electron'
import { createHash, randomBytes } from 'crypto'
import {
  copyFileSync,
  existsSync,
  mkdirSync,
  readdirSync,
  readFileSync,
  renameSync,
  rmSync,
  statSync,
  unlinkSync,
  writeFileSync
} from 'fs'
import { basename, dirname, join, relative, sep } from 'path'
import { readZipEntries, readZipEntry, ZipWriter, type ZipEntry } from '../archive'
import { closeDatabase, databasePath, getSqlite, isDatabaseOpen, openDatabase } from '../db/client'
import { SCHEMA_VERSION } from '../db/migrations'
import { AppError } from '../errors'
import { log } from '../logger'
import { audit } from './audit'
import { backupFolder, getSettings, setSetting } from './settings'
import { AUTO_BACKUP_KEEP } from '../../shared/constants'
import { todayIso } from '../../shared/dates'
import type { BackupInfo } from '../../shared/types'
import type { BackupStatus } from '../../shared/api'
import { tr } from '../language'

/**
 * A backup is one .zip file holding the database, every attachment (bill scans,
 * receipts, the logo) and a manifest with each file's size and SHA-256. It is written
 * to a `.partial` file, read back and checked in full, and only then renamed, so a
 * backup that exists is complete. Old backups that hold only the database (.db) can
 * still be restored.
 */

export const BACKUP_FORMAT = 1
const MANIFEST = 'manifest.json'
const DB_ENTRY = 'billwise.db'
const ATTACHMENTS = 'attachments'
const BACKUP_RE = /^BillWise-(backup|autobackup)-.*\.(zip|db)$/
const AUTO_PREFIX = 'BillWise-autobackup-'
const SAFETY_KEEP = 10

interface ManifestFile {
  path: string
  size: number
  sha256: string
}

export interface BackupManifest {
  app: 'BillWise'
  format: number
  appVersion: string
  schemaVersion: number
  createdAt: string
  files: ManifestFile[]
}

const sha256 = (data: Buffer): string => createHash('sha256').update(data).digest('hex')

function dataDir(): string {
  return app.getPath('userData')
}

function attachmentsDir(): string {
  return join(dataDir(), ATTACHMENTS)
}

function workDir(): string {
  const dir = join(dataDir(), 'tmp')
  mkdirSync(dir, { recursive: true })
  return dir
}

function stamp(d = new Date()): string {
  const p = (n: number): string => String(n).padStart(2, '0')
  return `${todayIso(d)}-${p(d.getHours())}${p(d.getMinutes())}${p(d.getSeconds())}`
}

/** Every file under a folder, as paths relative to `base` with forward slashes. */
function listFiles(folder: string, base: string): string[] {
  if (!existsSync(folder)) return []
  const out: string[] = []
  for (const name of readdirSync(folder, { withFileTypes: true })) {
    const full = join(folder, name.name)
    if (name.isDirectory()) out.push(...listFiles(full, base))
    else if (name.isFile()) out.push(relative(base, full).split(sep).join('/'))
  }
  return out
}

/** `folder/prefix-stamp.zip`, or `-2`, `-3`… when a backup was already made in the same second. */
function freshBackupPath(folder: string, prefix: string): string {
  const base = `${prefix}${stamp()}`
  let path = join(folder, `${base}.zip`)
  for (let n = 2; existsSync(path); n++) path = join(folder, `${base}-${n}.zip`)
  return path
}

function info(path: string): BackupInfo {
  const st = statSync(path)
  return { fileName: basename(path), path, size: st.size, modifiedAt: st.mtime.toISOString() }
}

// ---------- Writing ----------

/** Write a complete backup archive to `destination`, check it, then put it in place. */
export async function createBackupArchive(destination: string): Promise<BackupInfo> {
  const partial = `${destination}.partial`
  const snapshot = join(workDir(), `snapshot-${randomBytes(4).toString('hex')}.db`)
  if (existsSync(partial)) unlinkSync(partial)
  const zip = new ZipWriter(partial)
  try {
    // SQLite's online backup gives a consistent copy even while the app is in use.
    await getSqlite().backup(snapshot)
    const files: ManifestFile[] = []
    const dbData = readFileSync(snapshot)
    zip.add(DB_ENTRY, dbData, true)
    files.push({ path: DB_ENTRY, size: dbData.length, sha256: sha256(dbData) })
    for (const rel of listFiles(attachmentsDir(), dataDir())) {
      const full = join(dataDir(), rel)
      const data = readFileSync(full)
      zip.add(rel, data, false, statSync(full).mtime)
      files.push({ path: rel, size: data.length, sha256: sha256(data) })
    }
    const manifest: BackupManifest = {
      app: 'BillWise',
      format: BACKUP_FORMAT,
      appVersion: app.getVersion(),
      schemaVersion: SCHEMA_VERSION,
      createdAt: new Date().toISOString(),
      files
    }
    zip.add(MANIFEST, Buffer.from(JSON.stringify(manifest, null, 2)), true)
    zip.close()
    verifyBackupArchive(partial)
    if (existsSync(destination)) unlinkSync(destination)
    renameSync(partial, destination)
    log.info('Backup written', { file: destination, files: files.length })
    return info(destination)
  } catch (err) {
    zip.abort()
    if (existsSync(partial)) unlinkSync(partial)
    throw err
  } finally {
    if (existsSync(snapshot)) unlinkSync(snapshot)
  }
}

// ---------- Checking ----------

function readManifest(path: string, entries: ZipEntry[]): BackupManifest {
  const entry = entries.find((e) => e.name === MANIFEST)
  if (!entry) throw new AppError('VALIDATION', 'This is not a BillWise backup file.')
  let manifest: BackupManifest
  try {
    manifest = JSON.parse(readZipEntry(path, entry).toString('utf8')) as BackupManifest
  } catch {
    throw new AppError('VALIDATION', 'The backup file is damaged.')
  }
  if (manifest.app !== 'BillWise' || !Array.isArray(manifest.files)) {
    throw new AppError('VALIDATION', 'This is not a BillWise backup file.')
  }
  if (manifest.format > BACKUP_FORMAT || manifest.schemaVersion > SCHEMA_VERSION) {
    throw new AppError('VALIDATION', 'This backup was made by a newer version of BillWise.')
  }
  return manifest
}

/** A path inside the archive that stays inside the data folder when extracted. */
function safeEntryPath(path: string): boolean {
  return (
    (path === DB_ENTRY || path.startsWith(`${ATTACHMENTS}/`)) &&
    !path.split('/').some((part) => part === '..' || part === '.' || part === '') &&
    !/[\\:]/.test(path)
  )
}

/**
 * Read every file in the archive back and compare it with the manifest: present,
 * same size, same SHA-256, and a sound database. Throws on the first problem.
 */
export function verifyBackupArchive(path: string): BackupManifest {
  let entries: ZipEntry[]
  try {
    entries = readZipEntries(path)
  } catch (err) {
    throw new AppError('VALIDATION', (err as Error).message)
  }
  const manifest = readManifest(path, entries)
  if (!manifest.files.some((f) => f.path === DB_ENTRY)) {
    throw new AppError('VALIDATION', 'The backup has no database in it.')
  }
  const byName = new Map(entries.map((e) => [e.name, e]))
  for (const f of manifest.files) {
    if (!safeEntryPath(f.path)) throw new AppError('VALIDATION', 'The backup file is damaged.')
    const entry = byName.get(f.path)
    if (!entry) throw new AppError('VALIDATION', `The backup is missing ${f.path}.`)
    let data: Buffer
    try {
      data = readZipEntry(path, entry)
    } catch (err) {
      throw new AppError('VALIDATION', (err as Error).message)
    }
    if (data.length !== f.size || sha256(data) !== f.sha256) {
      throw new AppError('VALIDATION', `The file ${f.path} in the backup is damaged.`)
    }
    if (f.path === DB_ENTRY) {
      const check = join(workDir(), `verify-${randomBytes(4).toString('hex')}.db`)
      try {
        writeFileSync(check, data)
        validateDatabaseFile(check)
      } finally {
        if (existsSync(check)) unlinkSync(check)
      }
    }
  }
  return manifest
}

/** Integrity, schema version and the main tables of a database file. */
export function validateDatabaseFile(path: string): void {
  let check: Database.Database | null = null
  try {
    check = new Database(path, { readonly: true, fileMustExist: true })
    const integrity = check.pragma('integrity_check', { simple: true })
    if (integrity !== 'ok')
      throw new AppError('VALIDATION', 'The database in this backup is damaged.')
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

// ---------- Backups the user sees ----------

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
    .filter((f) => BACKUP_RE.test(f))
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
    title: tr('Choose the backup folder (USB drive or a Google Drive synced folder)'),
    defaultPath: backupFolder(),
    properties: ['openDirectory', 'createDirectory']
  }
  const res = win ? await dialog.showOpenDialog(win, options) : await dialog.showOpenDialog(options)
  if (res.canceled || !res.filePaths[0]) return null
  setSetting('backupFolder', res.filePaths[0], userId)
  audit(userId, 'update', 'settings', null, null, { backupFolder: res.filePaths[0] })
  log.info('Backup folder changed', { folder: res.filePaths[0] })
  return res.filePaths[0]
}

/** One-click manual backup: `BillWise-backup-YYYY-MM-DD-HHMMSS.zip`, so several a day are kept. */
export async function backupNow(userId: number): Promise<BackupInfo> {
  const folder = backupFolder()
  ensureFolder(folder)
  try {
    const result = await createBackupArchive(freshBackupPath(folder, 'BillWise-backup-'))
    audit(userId, 'backup', 'database', null, null, { path: result.path })
    return result
  } catch (err) {
    log.error('Manual backup failed', err, { folder })
    if (err instanceof AppError) throw err
    throw new AppError(
      'BUSINESS_RULE',
      `The backup could not be written: ${(err as Error).message}`
    )
  }
}

/** On app close: a full backup in the backup folder, keeping the newest 30 automatic copies. */
export async function runAutoBackup(): Promise<void> {
  if (!isDatabaseOpen()) return
  const settings = getSettings()
  if (!settings.autoBackup) return
  const folder = backupFolder()
  ensureFolder(folder)
  await createBackupArchive(freshBackupPath(folder, AUTO_PREFIX))
  const autos = readdirSync(folder)
    .filter((f) => f.startsWith(AUTO_PREFIX) && /\.(zip|db)$/.test(f))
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

// ---------- Restore ----------

export interface RestoreResult {
  restored: boolean
  /** Bills, receipts or the logo that point at a file the backup did not have. */
  missingFiles?: number
}

function missingAttachmentCount(): number {
  const db = getSqlite()
  const paths = [
    ...db.prepare('SELECT attachment_path AS p FROM bills WHERE attachment_path IS NOT NULL').all(),
    ...db.prepare('SELECT receipt_path AS p FROM expenses WHERE receipt_path IS NOT NULL').all()
  ].map((r) => (r as { p: string }).p)
  const logo = getSettings().logoPath
  if (logo) paths.push(logo)
  return paths.filter((p) => !existsSync(join(dataDir(), p))).length
}

function pruneSafetyCopies(folder: string): void {
  const copies = readdirSync(folder)
    .filter((f) => f.startsWith('billwise-before-restore-'))
    .sort()
    .reverse()
  for (const f of copies.slice(SAFETY_KEEP)) {
    try {
      unlinkSync(join(folder, f))
    } catch {
      // keep it
    }
  }
}

/**
 * Replace the current data with a backup (.zip, or an older database-only .db).
 * The backup is fully checked first and a full safety copy of the current data is
 * made. If any step of the swap fails, everything is put back, the original
 * database is reopened and the error says nothing was changed.
 */
export async function restoreFromFile(source: string, userId: number): Promise<RestoreResult> {
  const target = databasePath()
  if (source === target) {
    throw new AppError('VALIDATION', 'Choose a backup file, not the live database.')
  }
  const isZip = source.toLowerCase().endsWith('.zip')
  const staged = `${target}.restoring`
  const stagedAttachments = join(dataDir(), 'attachments.restoring')
  const cleanStaging = (): void => {
    if (existsSync(staged)) unlinkSync(staged)
    rmSync(stagedAttachments, { recursive: true, force: true })
  }

  // 1. Check the backup and stage its contents next to the live data.
  cleanStaging()
  try {
    if (isZip) {
      const manifest = verifyBackupArchive(source)
      const entries = new Map(readZipEntries(source).map((e) => [e.name, e]))
      for (const f of manifest.files) {
        const data = readZipEntry(source, entries.get(f.path)!)
        const out =
          f.path === DB_ENTRY ? staged : join(stagedAttachments, ...f.path.split('/').slice(1))
        mkdirSync(dirname(out), { recursive: true })
        writeFileSync(out, data)
      }
      mkdirSync(stagedAttachments, { recursive: true })
    } else {
      validateDatabaseFile(source)
      copyFileSync(source, staged)
    }
    validateDatabaseFile(staged)
  } catch (err) {
    cleanStaging()
    log.warn('Restore refused: the backup did not pass its checks', {
      file: source,
      reason: (err as Error).message
    })
    throw err
  }

  // 2. A full copy of the current data, in case the restored data is not what was wanted.
  const safetyDir = join(dataDir(), 'restore-safety-copies')
  mkdirSync(safetyDir, { recursive: true })
  const safety = await createBackupArchive(
    join(safetyDir, `billwise-before-restore-${stamp()}.zip`)
  )
  pruneSafetyCopies(safetyDir)

  // 3. Swap. Every move is recorded so it can be undone.
  const aside = `${target}.before-restore`
  const oldAttachments = join(dataDir(), `attachments.before-restore`)
  const undo: Array<() => void> = []
  closeDatabase()
  try {
    rmSync(oldAttachments, { recursive: true, force: true })
    for (const suffix of ['-wal', '-shm', '']) {
      if (existsSync(aside + suffix)) unlinkSync(aside + suffix)
    }
    for (const suffix of ['-wal', '-shm', '']) {
      if (!existsSync(target + suffix)) continue
      renameSync(target + suffix, aside + suffix)
      undo.push(() => renameSync(aside + suffix, target + suffix))
    }
    renameSync(staged, target)
    undo.push(() => unlinkSync(target))
    if (isZip) {
      if (existsSync(attachmentsDir())) {
        renameSync(attachmentsDir(), oldAttachments)
        undo.push(() => renameSync(oldAttachments, attachmentsDir()))
      }
      renameSync(stagedAttachments, attachmentsDir())
      undo.push(() => renameSync(attachmentsDir(), stagedAttachments))
    }
    // Opening runs any database updates the backup needs and proves it works.
    openDatabase()
  } catch (err) {
    closeDatabase()
    const undoErrors: string[] = []
    for (const step of undo.reverse()) {
      try {
        step()
      } catch (e) {
        undoErrors.push((e as Error).message)
      }
    }
    cleanStaging()
    log.error('Restore failed while swapping files; the current data was put back', err, {
      file: source,
      undoErrors
    })
    try {
      openDatabase()
    } catch (reopenErr) {
      log.error('Could not reopen the database after a failed restore', reopenErr)
      throw new AppError(
        'INTERNAL',
        `The restore failed and BillWise could not reopen its data. Close BillWise and open it again. A full copy of your data is at ${safety.path}.`
      )
    }
    throw new AppError(
      'BUSINESS_RULE',
      `The backup could not be restored: ${(err as Error).message}. Your current data was not changed. If another program (such as antivirus) is using the BillWise files, close it and try again.`
    )
  }

  // 4. Tidy up. The safety copy keeps the old data.
  for (const suffix of ['-wal', '-shm', '']) {
    try {
      if (existsSync(aside + suffix)) unlinkSync(aside + suffix)
    } catch {
      // harmless leftover
    }
  }
  rmSync(oldAttachments, { recursive: true, force: true })
  const missingFiles = missingAttachmentCount()
  // The restored database may not have the signed-in user, so the entry has no user id.
  audit(null, 'restore', 'database', null, null, { from: source, byUserId: userId, missingFiles })
  log.info('Backup restored', { file: source, safetyCopy: safety.path, missingFiles })
  return { restored: true, missingFiles }
}

/** Restore chosen in Settings: pick a file, restore it, then restart the app. */
export async function restoreFromBackup(
  sender: WebContents,
  userId: number
): Promise<RestoreResult> {
  const win = BrowserWindow.fromWebContents(sender)
  const options: Electron.OpenDialogOptions = {
    title: tr('Choose a BillWise backup to restore'),
    defaultPath: backupFolder(),
    properties: ['openFile'],
    filters: [{ name: tr('BillWise backup'), extensions: ['zip', 'db'] }]
  }
  const res = win ? await dialog.showOpenDialog(win, options) : await dialog.showOpenDialog(options)
  if (res.canceled || !res.filePaths[0]) return { restored: false }
  const result = await restoreFromFile(res.filePaths[0], userId)
  setTimeout(() => {
    app.relaunch()
    app.exit(0)
  }, 1500)
  return result
}
