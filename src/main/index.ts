import { app, BrowserWindow, dialog } from 'electron'
import { join } from 'path'
import { closeDatabase, databasePath, openDatabase } from './db/client'
import { SCHEMA_VERSION } from './db/migrations'
import { registerIpc } from './ipc'
import { log } from './logger'
import { runAutoBackup } from './services/backup'
import { createMainWindow } from './window'
import { tr } from './language'
import { startUpdater } from './updater'

// Keep data in %APPDATA%\BillWise regardless of how the package is named.
// BILLWISE_DATA_DIR points the app at another folder, for support and for testing an
// installed copy without touching the shop's real data.
app.setPath(
  'userData',
  process.env['BILLWISE_DATA_DIR'] || join(app.getPath('appData'), 'BillWise')
)

// ---------- Errors nobody caught ----------

let lastErrorDialog = 0

function reportFatal(kind: string, err: unknown): void {
  log.error(`${kind} in the main process`, err)
  if (!app.isReady()) return
  // At most one dialog a minute, so a repeating error cannot bury the user in dialogs.
  if (Date.now() - lastErrorDialog < 60_000) return
  lastErrorDialog = Date.now()
  const parent = BrowserWindow.getAllWindows().find((w) => w.isVisible())
  const options: Electron.MessageBoxOptions = {
    type: 'error',
    title: 'BillWise',
    message: tr('BillWise ran into an unexpected problem.'),
    detail: tr(
      'It was recorded in the log file. Your saved data is safe.\n\nRestart BillWise if something does not work as expected.'
    ),
    buttons: [tr('Continue'), tr('Restart BillWise')],
    defaultId: 0,
    cancelId: 0,
    noLink: true
  }
  void (parent ? dialog.showMessageBox(parent, options) : dialog.showMessageBox(options)).then(
    ({ response }) => {
      if (response === 1) {
        app.relaunch()
        app.quit()
      }
    }
  )
}

process.on('uncaughtException', (err) => reportFatal('Uncaught exception', err))
process.on('unhandledRejection', (reason) => reportFatal('Unhandled promise rejection', reason))

if (!app.requestSingleInstanceLock()) {
  app.quit()
} else {
  let mainWindow: BrowserWindow | null = null
  let shuttingDown = false

  app.on('second-instance', () => {
    if (mainWindow) {
      if (mainWindow.isMinimized()) mainWindow.restore()
      mainWindow.focus()
    }
  })

  app.on('child-process-gone', (_event, details) => {
    if (details.reason !== 'clean-exit') {
      log.warn('A helper process stopped', { type: details.type, reason: details.reason })
    }
  })

  app.whenReady().then(() => {
    app.setAppUserModelId('com.billwise.desktop')
    log.info('BillWise starting', {
      version: app.getVersion(),
      electron: process.versions.electron,
      schema: SCHEMA_VERSION,
      packaged: app.isPackaged,
      dataFolder: app.getPath('userData')
    })
    try {
      openDatabase()
      log.info('Database opened', { path: databasePath() })
    } catch (err) {
      log.error('Could not open the database', err)
      dialog.showErrorBox(
        'BillWise could not open its database',
        `${(err as Error).message}\n\nThe app will now close.`
      )
      app.exit(1)
      return
    }
    registerIpc()
    mainWindow = createMainWindow()
    startUpdater()
    app.on('activate', () => {
      if (BrowserWindow.getAllWindows().length === 0) mainWindow = createMainWindow()
    })
  })

  app.on('window-all-closed', () => {
    app.quit()
  })

  // Auto backup on close, then close the database cleanly. Windows are hidden first
  // so the app does not look frozen while a large backup is written.
  app.on('before-quit', (event) => {
    if (shuttingDown) return
    event.preventDefault()
    shuttingDown = true
    for (const w of BrowserWindow.getAllWindows()) w.hide()
    runAutoBackup()
      .catch((err) => log.error('Automatic backup on close failed', err))
      .finally(() => {
        closeDatabase()
        log.info('BillWise closed')
        app.quit()
      })
  })
}
