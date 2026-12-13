import { app } from 'electron'
import { autoUpdater } from 'electron-updater'
import { log } from './logger'
import type { UpdateStatus } from '../shared/api'

/**
 * Automatic updates from the public BillWise repo's GitHub Releases (see `publish` in
 * electron-builder.yml). The app only ever reads the
 * public release files, so no token is shipped.
 *
 * Flow: check shortly after start and every few hours, download quietly, then the
 * screens offer "Restart now". If the shop chooses Later, the update installs the next
 * time BillWise closes, after the usual backup on close. The database is updated on
 * the next start, with an automatic safety copy first.
 */

const FIRST_CHECK_DELAY_MS = 20_000
const CHECK_EVERY_MS = 4 * 60 * 60_000

let status: UpdateStatus = { state: 'idle', currentVersion: app.getVersion() }
let started = false

function set(next: Omit<UpdateStatus, 'currentVersion'>): void {
  status = { ...next, currentVersion: app.getVersion() }
}

export function updateStatus(): UpdateStatus {
  return status
}

/** Updates only work in the installed app: a development run has no release feed. */
export function updatesEnabled(): boolean {
  return app.isPackaged && !process.env['BILLWISE_DISABLE_UPDATES']
}

export function startUpdater(): void {
  if (started) return
  started = true
  if (!updatesEnabled()) {
    set({ state: 'disabled' })
    return
  }

  autoUpdater.logger = {
    info: (m: unknown) => log.info(String(m), undefined, 'updater'),
    warn: (m: unknown) => log.warn(String(m), undefined, 'updater'),
    error: (m: unknown) => log.error(String(m), undefined, undefined, 'updater'),
    debug: () => undefined
  }
  autoUpdater.autoDownload = true
  autoUpdater.autoInstallOnAppQuit = true
  // Updates come only from the NSIS installer in the release; never fetch a web installer.
  autoUpdater.disableWebInstaller = true
  autoUpdater.allowPrerelease = false
  autoUpdater.allowDowngrade = false

  autoUpdater.on('checking-for-update', () => {
    if (status.state !== 'downloading' && status.state !== 'ready') set({ state: 'checking' })
  })
  autoUpdater.on('update-not-available', () => set({ state: 'none' }))
  autoUpdater.on('update-available', (info) => {
    log.info('Update available', { version: info.version })
    set({ state: 'downloading', version: info.version, percent: 0 })
  })
  autoUpdater.on('download-progress', (p) => {
    set({ state: 'downloading', version: status.version, percent: Math.round(p.percent) })
  })
  autoUpdater.on('update-downloaded', (info) => {
    log.info('Update downloaded and ready to install', { version: info.version })
    set({ state: 'ready', version: info.version })
  })
  autoUpdater.on('error', (err) => {
    // Usually no internet. Not shown unless the owner asked to check.
    log.warn('Update check failed', { message: err?.message })
    if (status.state !== 'ready') set({ state: 'error', message: err?.message })
  })

  setTimeout(() => void checkForUpdates(), FIRST_CHECK_DELAY_MS)
  setInterval(() => void checkForUpdates(), CHECK_EVERY_MS)
}

export async function checkForUpdates(): Promise<UpdateStatus> {
  if (!updatesEnabled()) return status
  if (status.state === 'downloading' || status.state === 'ready') return status
  try {
    await autoUpdater.checkForUpdates()
  } catch {
    // Reported through the 'error' event above.
  }
  return status
}

/** Restart now: close as usual (backup on close), install silently, start again. */
export function installUpdateNow(): void {
  if (status.state !== 'ready') return
  log.info('Restarting to install the update', { version: status.version })
  setImmediate(() => autoUpdater.quitAndInstall(true, true))
}
