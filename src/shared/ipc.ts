/** Channel the preload script uses to call into the main process. */
export const IPC_INVOKE = 'billwise:invoke'
/** Channel a hidden report window uses to say it has finished rendering. */
export const IPC_PRINT_READY = 'billwise:print-ready'
/** Channel the screens use to record an error in the log file. */
export const IPC_LOG = 'billwise:log'

/** What a screen sends when something fails. Never put form values or PINs here. */
export interface RendererErrorReport {
  kind: 'error' | 'unhandledrejection' | 'react'
  message: string
  stack?: string
  componentStack?: string
  route?: string
}

export type ErrorCode =
  | 'VALIDATION'
  | 'NOT_FOUND'
  | 'CONFLICT'
  | 'FORBIDDEN'
  | 'UNAUTHENTICATED'
  | 'BUSINESS_RULE'
  | 'INTERNAL'

export interface IpcError {
  code: ErrorCode
  message: string
  field?: string
}

export type IpcResult<T> = { ok: true; data: T } | { ok: false; error: IpcError }
