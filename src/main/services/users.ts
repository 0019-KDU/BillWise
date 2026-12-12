import bcrypt from 'bcryptjs'
import { getSqlite } from '../db/client'
import { AppError, notFound, rule } from '../errors'
import { log } from '../logger'
import { lockoutDelayMs, waitText } from '../lockout-policy'
import { getSessionUser, setSessionUser } from '../session'
import { audit } from './audit'
import { getSettings, setSetting } from './settings'
import type { AuthStatus, SessionUser, User } from '../../shared/types'
import { OWNER_PIN_MESSAGE, OWNER_PIN_RE } from '../../shared/schemas'
import type {
  ChangePinInput,
  LoginInput,
  SetupOwnerInput,
  UserCreateInput,
  UserUpdateInput
} from '../../shared/schemas'

const BCRYPT_ROUNDS = 10

const USER_COLUMNS = `id, username, role, is_active AS isActive, created_at AS createdAt,
  updated_at AS updatedAt, created_by AS createdBy`

const mapUser = (r: User): User => ({ ...r, isActive: Boolean(r.isActive) })

function userCount(): number {
  return (getSqlite().prepare('SELECT COUNT(*) AS n FROM users').get() as { n: number }).n
}

function getUser(id: number): User {
  const row = getSqlite().prepare(`SELECT ${USER_COLUMNS} FROM users WHERE id = ?`).get(id) as
    User | undefined
  if (!row) throw notFound('User')
  return mapUser(row)
}

const toSession = (u: Pick<User, 'id' | 'username' | 'role'>): SessionUser => ({
  id: u.id,
  username: u.username,
  role: u.role
})

export function authStatus(): AuthStatus {
  return {
    needsSetup: userCount() === 0,
    user: getSessionUser(),
    shopName: getSettings().shopName
  }
}

/** First launch: create the owner account and shop name, then sign in. */
export function setupOwner(input: SetupOwnerInput): SessionUser {
  const db = getSqlite()
  const user = db.transaction(() => {
    if (userCount() > 0) throw rule('BillWise is already set up. Please sign in.')
    const info = db
      .prepare(`INSERT INTO users (username, pin_hash, role) VALUES (?, ?, 'owner')`)
      .run(input.username, bcrypt.hashSync(input.pin, BCRYPT_ROUNDS))
    const id = Number(info.lastInsertRowid)
    setSetting('shopName', input.shopName, id)
    audit(id, 'create', 'users', id, null, { username: input.username, role: 'owner' })
    return getUser(id)
  })()
  const session = toSession(user)
  setSessionUser(session)
  return session
}

interface AttemptRow {
  failures: number
  lockedUntil: string | null
}

function attempts(username: string): AttemptRow | undefined {
  return getSqlite()
    .prepare('SELECT failures, locked_until AS lockedUntil FROM login_attempts WHERE username = ?')
    .get(username) as AttemptRow | undefined
}

/** Count a wrong PIN and lock the name for longer each time. Stored, so a restart does not reset it. */
function recordFailure(username: string): void {
  const failures = (attempts(username)?.failures ?? 0) + 1
  const delay = lockoutDelayMs(failures)
  const now = Date.now()
  getSqlite()
    .prepare(
      `INSERT INTO login_attempts (username, failures, locked_until, last_failed_at)
       VALUES (@username, @failures, @lockedUntil, @now)
       ON CONFLICT(username) DO UPDATE SET failures = excluded.failures,
         locked_until = excluded.locked_until, last_failed_at = excluded.last_failed_at`
    )
    .run({
      username,
      failures,
      lockedUntil: delay ? new Date(now + delay).toISOString() : null,
      now: new Date(now).toISOString()
    })
  const user = getSqlite().prepare('SELECT id FROM users WHERE username = ?').get(username) as
    { id: number } | undefined
  audit(null, 'login_failed', 'users', user?.id ?? null, null, { username, failures })
  log.warn('Wrong PIN at sign-in', { username, failures, lockedForMs: delay })
}

export function login(input: LoginInput): SessionUser {
  const username = input.username
  const lock = attempts(username)?.lockedUntil
  const wait = lock ? Date.parse(lock) - Date.now() : 0
  if (wait > 0) {
    throw new AppError('UNAUTHENTICATED', `Too many wrong PINs. Try again in ${waitText(wait)}.`)
  }
  const row = getSqlite()
    .prepare(
      'SELECT id, username, role, pin_hash AS pinHash, is_active AS isActive FROM users WHERE username = ?'
    )
    .get(username) as (SessionUser & { pinHash: string; isActive: number }) | undefined

  if (!row || !row.isActive || !bcrypt.compareSync(input.pin, row.pinHash)) {
    recordFailure(username)
    throw new AppError('UNAUTHENTICATED', 'Wrong username or PIN.')
  }
  getSqlite().prepare('DELETE FROM login_attempts WHERE username = ?').run(username)
  const session = toSession(row)
  setSessionUser(session)
  audit(session.id, 'login', 'users', session.id)
  log.info('Signed in', { username: session.username, role: session.role })
  return session
}

export function logout(): void {
  const user = getSessionUser()
  if (user) audit(user.id, 'logout', 'users', user.id)
  setSessionUser(null)
}

export function changePin(input: ChangePinInput, actor: SessionUser): void {
  if (actor.role === 'owner' && !OWNER_PIN_RE.test(input.newPin)) {
    throw new AppError('VALIDATION', OWNER_PIN_MESSAGE, 'newPin')
  }
  const db = getSqlite()
  const row = db.prepare('SELECT pin_hash AS pinHash FROM users WHERE id = ?').get(actor.id) as
    { pinHash: string } | undefined
  if (!row || !bcrypt.compareSync(input.currentPin, row.pinHash)) {
    throw new AppError('VALIDATION', 'Your current PIN is wrong.', 'currentPin')
  }
  db.transaction(() => {
    db.prepare('UPDATE users SET pin_hash = ? WHERE id = ?').run(
      bcrypt.hashSync(input.newPin, BCRYPT_ROUNDS),
      actor.id
    )
    audit(actor.id, 'update', 'users', actor.id, null, { pin: 'changed' })
  })()
}

export function listUsers(): User[] {
  return (
    getSqlite()
      .prepare(`SELECT ${USER_COLUMNS} FROM users ORDER BY username COLLATE NOCASE`)
      .all() as User[]
  ).map(mapUser)
}

export function createUser(input: UserCreateInput, actor: SessionUser): User {
  const db = getSqlite()
  return db.transaction(() => {
    const info = db
      .prepare('INSERT INTO users (username, pin_hash, role, created_by) VALUES (?, ?, ?, ?)')
      .run(input.username, bcrypt.hashSync(input.pin, BCRYPT_ROUNDS), input.role, actor.id)
    const created = getUser(Number(info.lastInsertRowid))
    audit(actor.id, 'create', 'users', created.id, null, created)
    return created
  })()
}

function activeOwnerCount(): number {
  return (
    getSqlite()
      .prepare(`SELECT COUNT(*) AS n FROM users WHERE role = 'owner' AND is_active = 1`)
      .get() as {
      n: number
    }
  ).n
}

export function updateUser(input: UserUpdateInput, actor: SessionUser): User {
  const db = getSqlite()
  return db.transaction(() => {
    const before = getUser(input.id)
    const role = input.role ?? before.role
    const isActive = input.isActive ?? before.isActive
    const losesOwner = before.role === 'owner' && before.isActive && (role !== 'owner' || !isActive)
    if (losesOwner && activeOwnerCount() <= 1) {
      throw rule('Keep at least one active owner account.')
    }
    if (input.pin && role === 'owner' && !OWNER_PIN_RE.test(input.pin)) {
      throw new AppError('VALIDATION', OWNER_PIN_MESSAGE, 'pin')
    }
    db.prepare('UPDATE users SET role = ?, is_active = ? WHERE id = ?').run(
      role,
      isActive ? 1 : 0,
      input.id
    )
    if (input.pin) {
      db.prepare('UPDATE users SET pin_hash = ? WHERE id = ?').run(
        bcrypt.hashSync(input.pin, BCRYPT_ROUNDS),
        input.id
      )
    }
    const after = getUser(input.id)
    audit(actor.id, 'update', 'users', input.id, before, {
      ...after,
      pin: input.pin ? 'reset' : undefined
    })
    // If the signed-in user changed their own role, refresh the session.
    if (actor.id === after.id) setSessionUser(after.isActive ? toSession(after) : null)
    return after
  })()
}
