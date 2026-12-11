import { app, BrowserWindow, dialog } from 'electron'
import { join } from 'path'
import { closeDatabase, openDatabase } from './db/client'
import { registerIpc } from './ipc'
import { runAutoBackup } from './services/backup'
import { createMainWindow } from './window'

// Keep data in %APPDATA%\BillWise regardless of how the package is named.
app.setPath('userData', join(app.getPath('appData'), 'BillWise'))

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

  app.whenReady().then(() => {
    app.setAppUserModelId('com.billwise.desktop')
    try {
      openDatabase()
    } catch (err) {
      dialog.showErrorBox(
        'BillWise could not open its database',
        `${(err as Error).message}\n\nThe app will now close.`
      )
      app.exit(1)
      return
    }
    registerIpc()
    mainWindow = createMainWindow()
    app.on('activate', () => {
      if (BrowserWindow.getAllWindows().length === 0) mainWindow = createMainWindow()
    })
  })

  app.on('window-all-closed', () => {
    app.quit()
  })

  // Auto backup on close, then close the database cleanly.
  app.on('before-quit', (event) => {
    if (shuttingDown) return
    event.preventDefault()
    shuttingDown = true
    runAutoBackup()
      .catch((err) => console.error('[billwise] auto backup failed', err))
      .finally(() => {
        closeDatabase()
        app.quit()
      })
  })
}
