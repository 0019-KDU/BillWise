import type { BillWiseApi } from '@shared/api'
import type { ErrorCode, IpcError } from '@shared/ipc'
import { t, tMessage } from './i18n'

/** An error returned by the main process, safe to show to the user. */
export class ApiError extends Error {
  code: ErrorCode
  field?: string
  constructor(error: IpcError) {
    super(error.message)
    this.name = 'ApiError'
    this.code = error.code
    this.field = error.field
  }
}

let onUnauthenticated: (() => void) | null = null
export function setUnauthenticatedHandler(handler: (() => void) | null): void {
  onUnauthenticated = handler
}

const modules = new Map<string, unknown>()

function moduleProxy(ns: string): unknown {
  if (!modules.has(ns)) {
    modules.set(
      ns,
      new Proxy(
        {},
        {
          get(_target, method) {
            if (typeof method !== 'string' || method === 'then') return undefined
            return async (input?: unknown) => {
              const res = await window.billwise.invoke(`${ns}.${method}`, input)
              if (res.ok) return res.data
              if (res.error.code === 'UNAUTHENTICATED' && ns !== 'auth') onUnauthenticated?.()
              throw new ApiError(res.error)
            }
          }
        }
      )
    )
  }
  return modules.get(ns)
}

/**
 * Typed client for the main process: `await api.bills.list({ status: 'overdue' })`.
 * Every call goes through the preload bridge to `<module>.<method>` in the main process.
 */
export const api = new Proxy({} as BillWiseApi, {
  get(_target, ns) {
    if (typeof ns !== 'string' || ns === 'then') return undefined
    return moduleProxy(ns)
  }
})

/** The error text to show, in the screen language. */
export function errorMessage(err: unknown): string {
  if (err instanceof Error) return tMessage(err.message)
  return t('Something went wrong.')
}
