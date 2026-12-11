import type { IpcResult } from '../shared/ipc'

declare global {
  interface Window {
    billwise: {
      invoke: (method: string, input?: unknown) => Promise<IpcResult<unknown>>
      printReady: (ok?: boolean, message?: string) => void
      platform: string
    }
  }
}

export {}
