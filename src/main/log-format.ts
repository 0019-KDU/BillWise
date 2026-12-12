/**
 * Formatting for the log file, kept free of Electron so it can be unit tested.
 * Logs never hold PINs, PIN hashes, tokens or form payloads: values under
 * sensitive keys are replaced, and callers pass short facts, not records.
 */

export type LogLevel = 'INFO' | 'WARN' | 'ERROR'

const SENSITIVE_KEY = /pin|password|passcode|secret|token|hash|cookie|authorization/i
const MAX_TEXT = 4000

/** Copy of a value with sensitive keys masked and size limited, safe to write to the log. */
export function redact(value: unknown, depth = 0): unknown {
  if (value === null || value === undefined) return value
  if (typeof value === 'string')
    return value.length > MAX_TEXT ? `${value.slice(0, MAX_TEXT)}…` : value
  if (typeof value !== 'object') return value
  if (depth > 4) return '[…]'
  if (value instanceof Error) return describeError(value)
  if (Array.isArray(value)) return value.slice(0, 20).map((v) => redact(v, depth + 1))
  const out: Record<string, unknown> = {}
  for (const [k, v] of Object.entries(value as Record<string, unknown>)) {
    out[k] = SENSITIVE_KEY.test(k) ? '[redacted]' : redact(v, depth + 1)
  }
  return out
}

export function describeError(err: unknown): {
  name: string
  message: string
  code?: string
  stack?: string
} {
  if (err instanceof Error) {
    const code = (err as { code?: unknown }).code
    return {
      name: err.name,
      message: err.message,
      code: typeof code === 'string' ? code : undefined,
      stack: err.stack?.split('\n').slice(0, 15).join('\n')
    }
  }
  return { name: 'NonError', message: String(err).slice(0, MAX_TEXT) }
}

/** One log line: `2026-12-12T10:15:30.123Z ERROR [main] message {"details":…}` */
export function formatLine(
  level: LogLevel,
  source: string,
  message: string,
  details?: unknown,
  now: Date = new Date()
): string {
  const extra = details === undefined ? '' : ` ${JSON.stringify(redact(details))}`
  return `${now.toISOString()} ${level.padEnd(5)} [${source}] ${message.replace(/\r?\n/g, ' ')}${extra}\n`
}
