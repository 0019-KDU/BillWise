import type { IpcResult, RendererErrorReport } from '../shared/ipc'

declare global {
  interface Window {
    billwise: {
      invoke: (method: string, input?: unknown) => Promise<IpcResult<unknown>>
      printReady: (ok?: boolean, message?: string) => void
      reportError: (report: RendererErrorReport) => void
      platform: string
    }
  }
}

export {}
