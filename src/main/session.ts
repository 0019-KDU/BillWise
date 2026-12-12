import type { SessionUser } from '../shared/types'

/**
 * The signed-in user. BillWise runs one window on one PC, so the session lives
 * in the main process and every IPC call is checked against it.
 * `lastActivity` moves on sign-in and when the screen reports the user is active.
 */
let current: SessionUser | null = null
let lastActivity = 0

export const getSessionUser = (): SessionUser | null => current

export const setSessionUser = (user: SessionUser | null, now = Date.now()): void => {
  current = user
  lastActivity = now
}

/** The user moved the mouse or typed: keep the session alive. */
export function touchSession(now = Date.now()): void {
  if (current) lastActivity = now
}

/** True when a user is signed in and has been idle longer than the limit. 0 means no limit. */
export function isSessionIdle(idleMinutes: number, now = Date.now()): boolean {
  return Boolean(current) && idleMinutes > 0 && now - lastActivity > idleMinutes * 60_000
}
