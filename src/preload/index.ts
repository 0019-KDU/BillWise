import { contextBridge, ipcRenderer } from 'electron'
import {
  IPC_INVOKE,
  IPC_LOG,
  IPC_PRINT_READY,
  type IpcResult,
  type RendererErrorReport
} from '../shared/ipc'

/**
 * The only bridge between the React screens and the main process.
 * Screens call `window.billwise.invoke('bills.list', input)` through the typed
 * client in `src/renderer/src/api.ts`; the main process validates and runs it.
 */
const bridge = {
  invoke: (method: string, input?: unknown): Promise<IpcResult<unknown>> =>
    ipcRenderer.invoke(IPC_INVOKE, method, input),
  printReady: (ok = true, message?: string): void => {
    ipcRenderer.send(IPC_PRINT_READY, { ok, message })
  },
  reportError: (report: RendererErrorReport): void => {
    ipcRenderer.send(IPC_LOG, report)
  },
  platform: process.platform
}

export type BillWiseBridge = typeof bridge

contextBridge.exposeInMainWorld('billwise', bridge)
