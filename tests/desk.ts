import { NextRequest } from 'next/server'
import { createUser, SESSION_COOKIE, startSession, type Role, type User } from '@/lib/auth'
import { getDatabase } from '@/lib/db'

type NewOrder = { id: number; status?: string; paidAt?: string | null; refundedAt?: string | null }

/** Empties the test database and adds one owner and one staff member. */
export function freshDesk(): { owner: User; staff: User } {
  const db = getDatabase()
  for (const table of ['order_events', 'order_lines', 'orders', 'sessions', 'users']) db.exec(`DELETE FROM ${table}`)
  return { owner: addUser('Ida', 'owner'), staff: addUser('Bram', 'staff') }
}

function addUser(name: string, role: Role): User {
  createUser(getDatabase(), name, role, `${name}-code`)
  const { id } = getDatabase().prepare('SELECT id FROM users WHERE name = ?').get(name) as { id: number }
  return { id, name, role }
}

/** Adds an order of two mugs and a jug: three items, $60.00. */
export function addOrder({ id, status = 'new', paidAt = null, refundedAt = null }: NewOrder) {
  const db = getDatabase()
  db.prepare('INSERT INTO orders (id, customer, town, status, placed_at, paid_at, refunded_at) VALUES (?, ?, ?, ?, ?, ?, ?)')
    .run(id, 'Test Customer', 'Eastmere', status, '2026-12-01T10:00:00Z', paidAt, refundedAt)
  const addLine = db.prepare('INSERT INTO order_lines (order_id, product, quantity, unit_price_cents) VALUES (?, ?, ?, ?)')
  addLine.run(id, 'Speckled mug', 2, 1800)
  addLine.run(id, 'Small jug', 1, 2400)
}

/** A request as the browser would send it, signed in when a user is given. */
export function requestAs(user: User | null, method: string, path: string, body?: object): NextRequest {
  const headers = new Headers({ 'Content-Type': 'application/json' })
  if (user) headers.set('Cookie', `${SESSION_COOKIE}=${startSession(getDatabase(), user)}`)
  return new NextRequest(`http://desk.test${path}`, { method, headers, body: body && JSON.stringify(body) })
}

/** What Next.js hands a route under /api/orders/[id]. */
export function orderParams(id: number) {
  return { params: Promise.resolve({ id: String(id) }) }
}

/** The lookup code the database gave an order, read straight from its row. */
export function lookupCodeOf(id: number): string {
  const row = getDatabase().prepare('SELECT lookup_code AS lookupCode FROM orders WHERE id = ?').get(id) as
    { lookupCode: string | null } | undefined
  if (!row?.lookupCode) throw new Error(`Order ${id} has no lookup code`)
  return row.lookupCode
}
