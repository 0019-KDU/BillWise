import { app, BrowserWindow, shell } from 'electron'
import { join } from 'path'

export const PRELOAD_PATH = join(__dirname, '../preload/index.js')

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

export function createMainWindow(): BrowserWindow {
  const win = new BrowserWindow({
    width: 1366,
    height: 860,
    minWidth: 1100,
    minHeight: 700,
    show: false,
    title: 'BillWise',
    autoHideMenuBar: true,
    backgroundColor: '#f5f5f5',
    webPreferences: {
      preload: PRELOAD_PATH,
      contextIsolation: true,
      nodeIntegration: false,
      sandbox: true
    }
  })
  win.once('ready-to-show', () => {
    win.maximize()
    win.show()
  })
  hardenWindow(win)
  void loadRenderer(win)
  return win
}
