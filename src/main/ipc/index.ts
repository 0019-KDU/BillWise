import { app, ipcMain } from 'electron'
import { toIpcError } from '../errors'
import { dispatch } from './router'
import { registerAllRoutes } from './routes'
import { IPC_INVOKE, type IpcResult } from '../../shared/ipc'

function isTrustedSender(url: string): boolean {
  if (url.startsWith('file://')) return true
  const devUrl = process.env['ELECTRON_RENDERER_URL']
  return !app.isPackaged && !!devUrl && url.startsWith(devUrl)
}

export function registerIpc(): void {
  registerAllRoutes()
  ipcMain.handle(
    IPC_INVOKE,
    async (event, method: unknown, input: unknown): Promise<IpcResult<unknown>> => {
      try {
        const url = event.senderFrame?.url ?? ''
        if (!isTrustedSender(url)) {
          return { ok: false, error: { code: 'FORBIDDEN', message: 'Untrusted caller.' } }
        }
        if (typeof method !== 'string') {
          return { ok: false, error: { code: 'VALIDATION', message: 'Invalid action.' } }
        }
        const data = await dispatch(method, input, event.sender)
        return { ok: true, data: data === undefined ? null : data }
      } catch (err) {
        return { ok: false, error: toIpcError(err) }
      }
    }
  )
}
