import bcrypt from 'bcryptjs'
import { getSqlite } from '../db/client'
import { AppError, notFound, rule } from '../errors'
import { getSessionUser, setSessionUser } from '../session'
import { audit } from './audit'
import { getSettings, setSetting } from './settings'
import type { AuthStatus, SessionUser, User } from '../../shared/types'
import type {
  ChangePinInput,
  LoginInput,
  SetupOwnerInput,
  UserCreateInput,
  UserUpdateInput
} from '../../shared/schemas'

const BCRYPT_ROUNDS = 10
const MAX_ATTEMPTS = 5
const LOCKOUT_MS = 30_000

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

const failures = new Map<string, { count: number; until: number }>()

export function login(input: LoginInput): SessionUser {
  const key = input.username.toLowerCase()
  const fail = failures.get(key)
  if (fail && fail.until > Date.now()) {
    const secs = Math.ceil((fail.until - Date.now()) / 1000)
    throw new AppError('UNAUTHENTICATED', `Too many wrong PINs. Try again in ${secs} seconds.`)
  }
  const row = getSqlite()
    .prepare(
      'SELECT id, username, role, pin_hash AS pinHash, is_active AS isActive FROM users WHERE username = ?'
    )
    .get(input.username) as (SessionUser & { pinHash: string; isActive: number }) | undefined

  if (!row || !row.isActive || !bcrypt.compareSync(input.pin, row.pinHash)) {
    const count = (fail?.count ?? 0) + 1
    failures.set(
      key,
      count >= MAX_ATTEMPTS ? { count: 0, until: Date.now() + LOCKOUT_MS } : { count, until: 0 }
    )
    throw new AppError('UNAUTHENTICATED', 'Wrong username or PIN.')
  }
  failures.delete(key)
  const session = toSession(row)
  setSessionUser(session)
  audit(session.id, 'login', 'users', session.id)
  return session
}

export function logout(): void {
  const user = getSessionUser()
  if (user) audit(user.id, 'logout', 'users', user.id)
  setSessionUser(null)
}

export function changePin(input: ChangePinInput, actor: SessionUser): void {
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
