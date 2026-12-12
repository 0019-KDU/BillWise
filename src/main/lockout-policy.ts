/**
 * How long a username is locked after wrong PINs. The first 4 mistakes are free;
 * from the 5th, the lock doubles each time: 30 s, 1 min, 2 min, 4 min … up to 30 min.
 * With a 30-minute lock, trying all 10,000 four-digit PINs would take about 7 months.
 */
export const FREE_ATTEMPTS = 4
export const FIRST_LOCK_MS = 30_000
export const MAX_LOCK_MS = 30 * 60_000

export function lockoutDelayMs(failures: number): number {
  if (failures <= FREE_ATTEMPTS) return 0
  return Math.min(MAX_LOCK_MS, FIRST_LOCK_MS * 2 ** (failures - FREE_ATTEMPTS - 1))
}

/** "45 seconds", "3 minutes": rounded up, for the sign-in message. */
export function waitText(ms: number): string {
  const secs = Math.ceil(ms / 1000)
  if (secs < 60) return `${secs} second${secs === 1 ? '' : 's'}`
  const mins = Math.ceil(secs / 60)
  return `${mins} minute${mins === 1 ? '' : 's'}`
}
