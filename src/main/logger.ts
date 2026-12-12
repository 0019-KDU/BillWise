import { app } from 'electron'
import { appendFileSync, existsSync, mkdirSync, renameSync, statSync, unlinkSync } from 'fs'
import { join } from 'path'
import { describeError, formatLine, type LogLevel } from './log-format'

/**
 * Plain-text log in `<data folder>\logs\billwise.log`. The file rotates at 2 MB and
 * the last 5 old files are kept (billwise.1.log is the newest), about 12 MB at most.
 * Writing never throws: a broken log must not break the app.
 */

const MAX_BYTES = 2 * 1024 * 1024
const KEEP_OLD_FILES = 5

export function logsFolder(): string {
  return join(app.getPath('userData'), 'logs')
}

function logFile(): string {
  return join(logsFolder(), 'billwise.log')
}

function rotateIfNeeded(file: string): void {
  if (!existsSync(file) || statSync(file).size < MAX_BYTES) return
  const old = (n: number): string => join(logsFolder(), `billwise.${n}.log`)
  if (existsSync(old(KEEP_OLD_FILES))) unlinkSync(old(KEEP_OLD_FILES))
  for (let n = KEEP_OLD_FILES - 1; n >= 1; n--) {
    if (existsSync(old(n))) renameSync(old(n), old(n + 1))
  }
  renameSync(file, old(1))
}

function write(level: LogLevel, source: string, message: string, details?: unknown): void {
  const line = formatLine(level, source, message, details)
  if (!app.isPackaged && process.env.BILLWISE_LOG_STDOUT !== '0') process.stdout.write(line)
  try {
    mkdirSync(logsFolder(), { recursive: true })
    const file = logFile()
    rotateIfNeeded(file)
    appendFileSync(file, line, 'utf8')
  } catch {
    // Nowhere left to report this; keep the app running.
  }
}

export const log = {
  info: (message: string, details?: unknown, source = 'main'): void =>
    write('INFO', source, message, details),
  warn: (message: string, details?: unknown, source = 'main'): void =>
    write('WARN', source, message, details),
  error: (message: string, err?: unknown, details?: unknown, source = 'main'): void =>
    write('ERROR', source, message, {
      ...(err === undefined ? {} : { error: describeError(err) }),
      ...(details === undefined ? {} : { details })
    })
}
