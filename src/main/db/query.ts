import { getSqlite } from './client'

type Params = Record<string, unknown>

/** Small helpers over prepared statements. Always use named parameters (`@name`), never string-built values. */
export function all<T>(sql: string, params: Params = {}): T[] {
  return getSqlite().prepare(sql).all(params) as T[]
}

export function get<T>(sql: string, params: Params = {}): T | undefined {
  return getSqlite().prepare(sql).get(params) as T | undefined
}

export function run(sql: string, params: Params = {}): { changes: number; lastId: number } {
  const info = getSqlite().prepare(sql).run(params)
  return { changes: info.changes, lastId: Number(info.lastInsertRowid) }
}

export function scalar(sql: string, params: Params = {}): number {
  const row = getSqlite().prepare(sql).raw(true).get(params) as unknown[] | undefined
  return Number(row?.[0] ?? 0)
}

/** Collects WHERE conditions and their parameters. */
export class Where {
  private parts: string[] = []
  readonly params: Params = {}

  add(condition: string, params: Params = {}): this {
    this.parts.push(condition)
    Object.assign(this.params, params)
    return this
  }

  when(test: unknown, condition: string, params: Params = {}): this {
    if (test !== undefined && test !== null && test !== '' && test !== false)
      this.add(condition, params)
    return this
  }

  toString(): string {
    return this.parts.length ? `WHERE ${this.parts.join(' AND ')}` : ''
  }
}

export const bool = (v: unknown): boolean => Boolean(v)
