import type { WebContents } from 'electron'
import type { z } from 'zod'
import { AppError, forbidden } from '../errors'
import { getSessionUser } from '../session'
import type { SessionUser } from '../../shared/types'

/**
 * Every IPC method is a route: an access level, an optional Zod schema for its
 * input, and a handler. The dispatcher checks the session and role, validates
 * the input, then runs the handler. Business rules live in the services.
 */

export type Access = 'public' | 'user' | 'owner'

export interface PublicCtx {
  user: SessionUser | null
  sender: WebContents
}
export interface AuthedCtx {
  user: SessionUser
  sender: WebContents
}

export interface RouteDef<O> {
  access: Access
  run: (raw: unknown, ctx: PublicCtx) => O | Promise<O>
}

type OutputOf<F> = F extends (...args: never[]) => Promise<infer O> ? O : never

/** A module's routes must implement every method of its API interface with matching output types. */
export type RouteMap<A> = { [K in keyof A]: RouteDef<OutputOf<A[K]>> }

type Handler<I, C, O> = (input: I, ctx: C) => O

export function route<S extends z.ZodTypeAny, O>(
  access: 'public',
  schema: S,
  handler: Handler<z.output<S>, PublicCtx, O>
): RouteDef<Awaited<O>>
export function route<S extends z.ZodTypeAny, O>(
  access: 'user' | 'owner',
  schema: S,
  handler: Handler<z.output<S>, AuthedCtx, O>
): RouteDef<Awaited<O>>
export function route<S extends z.ZodTypeAny, O>(
  access: Access,
  schema: S,
  handler: Handler<z.output<S>, never, O>
): RouteDef<Awaited<O>> {
  return {
    access,
    run: (raw, ctx) => handler(schema.parse(raw), ctx as never) as Awaited<O>
  }
}

export function action<O>(access: 'public', handler: (ctx: PublicCtx) => O): RouteDef<Awaited<O>>
export function action<O>(access: 'user' | 'owner', handler: (ctx: AuthedCtx) => O): RouteDef<Awaited<O>>
export function action<O>(access: Access, handler: (ctx: never) => O): RouteDef<Awaited<O>> {
  return { access, run: (_raw, ctx) => handler(ctx as never) as Awaited<O> }
}

const registry = new Map<string, RouteDef<unknown>>()

export function registerModule<A>(name: string, routes: RouteMap<A>): void {
  for (const [method, def] of Object.entries(routes as Record<string, RouteDef<unknown>>)) {
    registry.set(`${name}.${method}`, def)
  }
}

export async function dispatch(method: string, raw: unknown, sender: WebContents): Promise<unknown> {
  const def = registry.get(method)
  if (!def) throw new AppError('NOT_FOUND', `Unknown action: ${method}`)
  const user = getSessionUser()
  if (def.access !== 'public' && !user) {
    throw new AppError('UNAUTHENTICATED', 'Please sign in again.')
  }
  if (def.access === 'owner' && user?.role !== 'owner') {
    throw forbidden('Only the owner can do this.')
  }
  return def.run(raw, { user, sender })
}

/** Throw unless the user is the owner. For checks that depend on the record, not just the route. */
export function requireOwner(user: SessionUser, message?: string): void {
  if (user.role !== 'owner') throw forbidden(message)
}
