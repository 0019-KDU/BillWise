import type { WebContents } from 'electron'
import { dispatch } from '../../src/main/ipc/router'
import { toIpcError } from '../../src/main/errors'
import type { BillWiseApi } from '../../src/shared/api'
import type { ErrorCode, IpcError } from '../../src/shared/ipc'

/** An error from the main process, as the screens would receive it. */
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

/**
 * A typed client over the real router, like `src/renderer/src/api.ts` but without
 * the preload bridge. Every call is checked for session, role and Zod validation
 * exactly as it is when a screen calls it.
 */
export function createClient(sender: WebContents): BillWiseApi {
  const modules = new Map<string, unknown>()
  const moduleProxy = (ns: string): unknown => {
    if (!modules.has(ns)) {
      modules.set(
        ns,
        new Proxy(
          {},
          {
            get(_target, method) {
              if (typeof method !== 'string' || method === 'then') return undefined
              return async (input?: unknown) => {
                try {
                  const data = await dispatch(`${ns}.${method}`, input, sender)
                  return data === undefined ? null : data
                } catch (err) {
                  throw new ApiError(toIpcError(err))
                }
              }
            }
          }
        )
      )
    }
    return modules.get(ns)
  }
  return new Proxy({} as BillWiseApi, {
    get(_target, ns) {
      if (typeof ns !== 'string' || ns === 'then') return undefined
      return moduleProxy(ns)
    }
  })
}
