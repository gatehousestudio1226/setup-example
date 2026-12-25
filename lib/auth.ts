import { createHash, randomBytes, scryptSync, timingSafeEqual } from 'node:crypto'
import type { DatabaseSync } from 'node:sqlite'

export type Role = 'staff' | 'owner'
export type User = { id: number; name: string; role: Role }

export const SESSION_COOKIE = 'order_desk_session'
export const SESSION_SECONDS = 7 * 24 * 60 * 60
const HASH_BYTES = 32

function hashCode(code: string, salt: string): Buffer {
  return scryptSync(code, salt, HASH_BYTES)
}

function hashToken(token: string): string {
  return createHash('sha256').update(token).digest('hex')
}

/** Adds someone who can sign in. Only a hash of their code is stored. */
export function createUser(db: DatabaseSync, name: string, role: Role, code: string) {
  const salt = randomBytes(16).toString('hex')
  db.prepare('INSERT INTO users (name, role, code_salt, code_hash) VALUES (?, ?, ?, ?)')
    .run(name, role, salt, hashCode(code, salt).toString('hex'))
}

/** The user this name and code belong to, or null. */
export function checkCode(db: DatabaseSync, name: string, code: string): User | null {
  const row = db.prepare('SELECT id, name, role, code_salt, code_hash FROM users WHERE name = ?').get(name) as
    | (User & { code_salt: string; code_hash: string })
    | undefined
  // An unknown name is hashed too, so the answer takes the same time either way.
  const given = hashCode(code, row?.code_salt ?? '')
  if (!row || !timingSafeEqual(given, Buffer.from(row.code_hash, 'hex'))) return null
  return { id: row.id, name: row.name, role: row.role }
}

/** Signs a user in and returns the token for their cookie. */
export function startSession(db: DatabaseSync, user: User, now = new Date()): string {
  const token = randomBytes(32).toString('base64url')
  const expiresAt = new Date(now.getTime() + SESSION_SECONDS * 1000).toISOString()
  db.prepare('DELETE FROM sessions WHERE expires_at <= ?').run(now.toISOString())
  db.prepare('INSERT INTO sessions (token_hash, user_id, expires_at) VALUES (?, ?, ?)')
    .run(hashToken(token), user.id, expiresAt)
  return token
}

/** The signed-in user behind a cookie token, or null when it is unknown or has expired. */
export function findSession(db: DatabaseSync, token: string | undefined, now = new Date()): User | null {
  if (!token) return null
  const row = db.prepare(`
    SELECT users.id, users.name, users.role
    FROM sessions JOIN users ON users.id = sessions.user_id
    WHERE sessions.token_hash = ? AND sessions.expires_at > ?
  `).get(hashToken(token), now.toISOString()) as User | undefined
  return row ? { id: row.id, name: row.name, role: row.role } : null
}

/** Signs out: the token stops working at once. */
export function endSession(db: DatabaseSync, token: string) {
  db.prepare('DELETE FROM sessions WHERE token_hash = ?').run(hashToken(token))
}
