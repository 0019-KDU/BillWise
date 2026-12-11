import type { SessionUser } from '../shared/types'

/**
 * The signed-in user. BillWise runs one window on one PC, so the session lives
 * in the main process and every IPC call is checked against it.
 */
let current: SessionUser | null = null

export const getSessionUser = (): SessionUser | null => current
export const setSessionUser = (user: SessionUser | null): void => {
  current = user
}
