import { getSqlite } from '../db/client'
import type { AuditEntry, Paged } from '../../shared/types'
import type { AuditListInput } from '../../shared/schemas'

export type AuditAction =
  | 'create'
  | 'update'
  | 'void'
  | 'delete'
  | 'reverse'
  | 'status'
  | 'lock'
  | 'unlock'
  | 'login'
  | 'login_failed'
  | 'logout'
  | 'backup'
  | 'restore'

const SECRET_KEYS = new Set(['pinHash', 'pin_hash', 'pin'])

function serialize(value: unknown): string | null {
  if (value === undefined || value === null) return null
  return JSON.stringify(value, (key, v) => (SECRET_KEYS.has(key) ? '[hidden]' : v))
}

/** Record who changed what and when. Call inside the same transaction as the change. */
export function audit(
  userId: number | null,
  action: AuditAction,
  tableName: string,
  recordId: number | null,
  oldValue?: unknown,
  newValue?: unknown
): void {
  getSqlite()
    .prepare(
      `INSERT INTO audit_log (user_id, action, table_name, record_id, old_value, new_value)
       VALUES (?, ?, ?, ?, ?, ?)`
    )
    .run(userId, action, tableName, recordId, serialize(oldValue), serialize(newValue))
}

export function listAudit(input: AuditListInput = {}): Paged<AuditEntry> {
  const where: string[] = []
  const params: Record<string, unknown> = {}
  if (input.from) {
    where.push(`a.created_at >= @from`)
    params.from = new Date(`${input.from}T00:00:00`).toISOString()
  }
  if (input.to) {
    where.push(`a.created_at <= @to`)
    params.to = new Date(`${input.to}T23:59:59.999`).toISOString()
  }
  if (input.tableName) {
    where.push('a.table_name = @tableName')
    params.tableName = input.tableName
  }
  if (input.userId) {
    where.push('a.user_id = @userId')
    params.userId = input.userId
  }
  const whereSql = where.length ? `WHERE ${where.join(' AND ')}` : ''
  const db = getSqlite()
  const total = (
    db.prepare(`SELECT COUNT(*) AS n FROM audit_log a ${whereSql}`).get(params) as {
      n: number
    }
  ).n
  const rows = db
    .prepare(
      `SELECT a.id, a.user_id AS userId, u.username, a.action, a.table_name AS tableName,
              a.record_id AS recordId, a.old_value AS oldValue, a.new_value AS newValue,
              a.created_at AS createdAt
       FROM audit_log a LEFT JOIN users u ON u.id = a.user_id
       ${whereSql}
       ORDER BY a.id DESC
       LIMIT @limit OFFSET @offset`
    )
    .all({ ...params, limit: input.limit ?? 200, offset: input.offset ?? 0 }) as AuditEntry[]
  return { rows, total }
}
