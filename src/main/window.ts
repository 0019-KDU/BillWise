import { app, BrowserWindow, dialog, screen, shell } from 'electron'
import { join } from 'path'
import { log } from './logger'
import { tr } from './language'

export const PRELOAD_PATH = join(__dirname, '../preload/index.js')

/** Developer tools only while developing, never in the installed app. */
export const DEV_TOOLS = !app.isPackaged

/** Load the renderer into a window, optionally at a hash route such as `/print/monthly?month=2026-11`. */
export function loadRenderer(win: BrowserWindow, hashRoute = '/'): Promise<void> {
  const devUrl = process.env['ELECTRON_RENDERER_URL']
  if (!app.isPackaged && devUrl) {
    return win.loadURL(`${devUrl}#${hashRoute}`)
  }
  return win.loadFile(join(__dirname, '../renderer/index.html'), { hash: hashRoute })
}

/** Block new windows and navigation away from the app; open http(s) links in the system browser. */
export function hardenWindow(win: BrowserWindow): void {
  win.webContents.setWindowOpenHandler(({ url }) => {
    if (url.startsWith('https://') || url.startsWith('http://')) shell.openExternal(url)
    return { action: 'deny' }
  })
  win.webContents.on('will-navigate', (event, url) => {
    const current = win.webContents.getURL()
    if (url.split('#')[0] !== current.split('#')[0]) event.preventDefault()
  })
}

const CRASH_WINDOW_MS = 60_000
const AUTO_RELOADS = 2

/**
 * Bring the screen back after its process crashes. Up to 2 automatic reloads a minute;
 * after that the user chooses, so a screen that crashes on load cannot loop forever.
 */
export function watchRenderer(win: BrowserWindow): void {
  const crashes: number[] = []

  win.webContents.on('render-process-gone', (_event, details) => {
    log.error('The screen process stopped', undefined, {
      reason: details.reason,
      exitCode: details.exitCode
    })
    if (details.reason === 'clean-exit' || win.isDestroyed()) return
    const now = Date.now()
    while (crashes.length && now - crashes[0] > CRASH_WINDOW_MS) crashes.shift()
    crashes.push(now)
    if (crashes.length <= AUTO_RELOADS) {
      log.info('Reloading the screen after a crash')
      void loadRenderer(win)
      return
    }
    void dialog
      .showMessageBox(win, {
        type: 'error',
        title: 'BillWise',
        message: tr('BillWise keeps stopping.'),
        detail: tr(
          'The problem was recorded in the log file. Everything you saved is safe.\n\nTry again, or close BillWise and open it again.'
        ),
        buttons: [tr('Try again'), tr('Close BillWise')],
        defaultId: 0,
        cancelId: 1,
        noLink: true
      })
      .then(({ response }) => {
        if (win.isDestroyed()) return
        if (response === 0) {
          crashes.length = 0
          void loadRenderer(win)
        } else app.quit()
      })
  })

  let asking = false
  win.on('unresponsive', () => {
    log.warn('The screen stopped responding')
    if (asking || win.isDestroyed()) return
    asking = true
    void dialog
      .showMessageBox(win, {
        type: 'warning',
        title: 'BillWise',
        message: tr('BillWise is not responding.'),
        detail: tr('You can wait for it, or reload the screen. Everything you saved is safe.'),
        buttons: [tr('Wait'), tr('Reload')],
        defaultId: 0,
        cancelId: 0,
        noLink: true
      })
      .then(({ response }) => {
        asking = false
        if (response === 1 && !win.isDestroyed()) {
          log.info('User reloaded an unresponsive screen')
          win.webContents.forcefullyCrashRenderer()
        }
      })
  })
  win.on('responsive', () => log.info('The screen is responding again'))

  win.webContents.on('did-fail-load', (_event, code, description, url, isMainFrame) => {
    if (isMainFrame) log.error('The screen failed to load', undefined, { code, description, url })
  })
  win.webContents.on('preload-error', (_event, path, error) => {
    log.error('The preload script failed', error, { path })
  })
}

export function createMainWindow(): BrowserWindow {
  // Fit small laptop screens (for example 1366×768 at 125% scaling) as well as large monitors.
  const { width: areaW, height: areaH } = screen.getPrimaryDisplay().workAreaSize
  const win = new BrowserWindow({
    width: Math.min(1366, areaW),
    height: Math.min(860, areaH),
    minWidth: Math.min(960, areaW),
    minHeight: Math.min(600, areaH),
    show: false,
    title: 'BillWise',
    // The installed app takes its icon from BillWise.exe; in development Electron's own
    // icon would show, so use the app icon file directly.
    icon: app.isPackaged ? undefined : join(__dirname, '../../build/icon.png'),
    autoHideMenuBar: true,
    backgroundColor: '#f5f5f5',
    webPreferences: {
      preload: PRELOAD_PATH,
      contextIsolation: true,
      nodeIntegration: false,
      sandbox: true,
      devTools: DEV_TOOLS
    }
  })
  win.once('ready-to-show', () => {
    win.maximize()
    win.show()
  })
  win.webContents.once('did-finish-load', () => log.info('Main screen loaded'))
  hardenWindow(win)
  watchRenderer(win)
  void loadRenderer(win)
  return win
}
