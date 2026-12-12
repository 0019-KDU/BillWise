import { app, ipcMain } from 'electron'
import { toIpcError } from '../errors'
import { log } from '../logger'
import { dispatch } from './router'
import { registerAllRoutes } from './routes'
import { IPC_INVOKE, IPC_LOG, type IpcResult, type RendererErrorReport } from '../../shared/ipc'

export function isTrustedSender(url: string): boolean {
  if (url.startsWith('file://')) return true
  const devUrl = process.env['ELECTRON_RENDERER_URL']
  return !app.isPackaged && !!devUrl && url.startsWith(devUrl)
}

/** Log what went wrong, never the input: inputs can hold PINs and customer data. */
function logFailure(method: string, err: unknown, code: string): void {
  const sqliteCode = (err as { code?: unknown })?.code
  if (code === 'INTERNAL') log.error(`Action ${method} failed`, err)
  else if (typeof sqliteCode === 'string' && sqliteCode.startsWith('SQLITE')) {
    log.warn(`Action ${method} refused by the database`, { code: sqliteCode, result: code })
  }
}

const text = (v: unknown, max: number): string | undefined =>
  typeof v === 'string' ? v.slice(0, max) : undefined

let rendererReports = 0
setInterval(() => (rendererReports = 0), 60_000).unref()

export function registerIpc(): void {
  registerAllRoutes()
  ipcMain.handle(
    IPC_INVOKE,
    async (event, method: unknown, input: unknown): Promise<IpcResult<unknown>> => {
      try {
        const url = event.senderFrame?.url ?? ''
        if (!isTrustedSender(url)) {
          log.warn('Refused a call from an untrusted page', { url: url.slice(0, 200) })
          return { ok: false, error: { code: 'FORBIDDEN', message: 'Untrusted caller.' } }
        }
        if (typeof method !== 'string') {
          return { ok: false, error: { code: 'VALIDATION', message: 'Invalid action.' } }
        }
        const data = await dispatch(method, input, event.sender)
        return { ok: true, data: data === undefined ? null : data }
      } catch (err) {
        const error = toIpcError(err)
        logFailure(typeof method === 'string' ? method.slice(0, 60) : '?', err, error.code)
        return { ok: false, error }
      }
    }
  )

  // Errors from the screens. At most 30 a minute, so a render loop cannot flood the disk.
  ipcMain.on(IPC_LOG, (event, report: Partial<RendererErrorReport>) => {
    if (!isTrustedSender(event.senderFrame?.url ?? '')) return
    if (++rendererReports > 30) return
    log.error(
      `Screen error (${text(report?.kind, 30) ?? 'error'}): ${text(report?.message, 500) ?? ''}`,
      undefined,
      {
        route: text(report?.route, 200),
        stack: text(report?.stack, 3000),
        componentStack: text(report?.componentStack, 3000)
      },
      'renderer'
    )
  })
}
