import { timingSafeEqual } from 'node:crypto'
import type { DatabaseSync } from 'node:sqlite'
import type { User } from './auth.ts'
import { transaction } from './db.ts'

export const STATUSES = ['new', 'packed', 'sent', 'cancelled'] as const
export type Status = (typeof STATUSES)[number]

export type OrderSummary = {
  id: number
  customer: string
  town: string
  status: Status
  placedAt: string
  paidAt: string | null
  refundedAt: string | null
  itemCount: number
  totalCents: number
}
export type OrderLine = { id: number; product: string; quantity: number; unitPriceCents: number }
export type OrderEvent = { id: number; userName: string; what: string; happenedAt: string }
export type Order = OrderSummary & { lines: OrderLine[]; events: OrderEvent[] }

/**
 * What a customer may see of their own order. No names, town or history, so a forwarded
 * link shows nothing personal, and the desk's `Order` can't reach the customer page.
 */
export type CustomerOrder = {
  id: number
  status: Status
  placedAt: string
  paidAt: string | null
  refundedAt: string | null
  lines: OrderLine[]
  totalCents: number
}

export type OrderErrorCode = 'BAD_REQUEST' | 'NOT_ALLOWED' | 'NOT_FOUND' | 'WRONG_STATE'

/** A rule of the desk said no. The message is written for the person at the screen. */
export class OrderError extends Error {
  readonly code: OrderErrorCode

  constructor(code: OrderErrorCode, message: string) {
    super(message)
    this.code = code
  }
}

const NEXT_STATUSES: Record<Status, readonly Status[]> = {
  new: ['packed', 'cancelled'],
  packed: ['sent', 'cancelled'],
  sent: [],
  cancelled: [],
}

const SUMMARY_SQL = `
  SELECT orders.id, customer, town, status, placed_at AS placedAt, paid_at AS paidAt,
    refunded_at AS refundedAt,
    SUM(quantity) AS itemCount, SUM(quantity * unit_price_cents) AS totalCents
  FROM orders JOIN order_lines ON order_lines.order_id = orders.id
`

// One message for an unknown order, a wrong code and a malformed link, so a stranger
// can't tell whether an order number exists.
const CUSTOMER_NOT_FOUND = "We couldn't find that order."
// 2 hex characters for each of the 12 random bytes that migration 3 in lib/db.ts makes.
// Change both together: a code of another length never matches.
const LOOKUP_CODE_LENGTH = 24
// Compared against when the order doesn't exist, so a miss takes as long as a wrong code.
const NO_LOOKUP_CODE = '0'.repeat(LOOKUP_CODE_LENGTH)

type CustomerOrderRow = Omit<CustomerOrder, 'lines' | 'totalCents'> & { lookupCode: string | null }

/** True if `value` is one of the desk's statuses. */
export function isStatus(value: unknown): value is Status {
  return STATUSES.includes(value as Status)
}

/** True if an order with status `from` may be marked `to` next. */
export function canMove(from: Status, to: Status): boolean {
  return NEXT_STATUSES[from].includes(to)
}

/** Every order, newest first, or only those with one status. */
export function listOrders(db: DatabaseSync, status?: Status): OrderSummary[] {
  const where = status ? 'WHERE status = ?' : ''
  return db.prepare(`${SUMMARY_SQL} ${where} GROUP BY orders.id ORDER BY placed_at DESC, orders.id DESC`)
    .all(...(status ? [status] : [])) as OrderSummary[]
}

/** One order with its lines and its history. */
export function getOrder(db: DatabaseSync, id: number): Order {
  const summary = db.prepare(`${SUMMARY_SQL} WHERE orders.id = ? GROUP BY orders.id`).get(id) as OrderSummary | undefined
  if (!summary) throw new OrderError('NOT_FOUND', 'There is no order with that number.')
  const lines = readLines(db, id)
  const events = db.prepare(`
    SELECT id, user_name AS userName, what, happened_at AS happenedAt
    FROM order_events WHERE order_id = ? ORDER BY id
  `).all(id) as OrderEvent[]
  return { ...summary, lines, events }
}

/**
 * One order as its customer sees it, if `code` is that order's lookup code. A wrong code,
 * an unknown order and a malformed id or code all throw the same NOT_FOUND.
 */
export function findCustomerOrder(db: DatabaseSync, id: number, code: string): CustomerOrder {
  const row = Number.isSafeInteger(id)
    ? db.prepare(`
        SELECT id, status, placed_at AS placedAt, paid_at AS paidAt, refunded_at AS refundedAt,
          lookup_code AS lookupCode
        FROM orders WHERE id = ?
      `).get(id) as CustomerOrderRow | undefined
    : undefined
  const matches = isSameCode(code, row?.lookupCode ?? NO_LOOKUP_CODE)
  if (!row || !row.lookupCode || !matches) throw new OrderError('NOT_FOUND', CUSTOMER_NOT_FOUND)
  const lines = readLines(db, row.id)
  return {
    id: row.id,
    status: row.status,
    placedAt: row.placedAt,
    paidAt: row.paidAt,
    refundedAt: row.refundedAt,
    lines,
    totalCents: lines.reduce((total, line) => total + line.quantity * line.unitPriceCents, 0),
  }
}

/** The private code for an order's customer link. Only the desk's own order page shows it. */
export function getLookupCode(db: DatabaseSync, id: number): string {
  const row = db.prepare('SELECT lookup_code AS lookupCode FROM orders WHERE id = ?').get(id) as
    { lookupCode: string | null } | undefined
  if (!row?.lookupCode) throw new OrderError('NOT_FOUND', 'There is no order with that number.')
  return row.lookupCode
}

// timingSafeEqual needs equal lengths; a code of another length is simply not a match.
function isSameCode(given: string, stored: string): boolean {
  const givenBytes = Buffer.from(given)
  const storedBytes = Buffer.from(stored)
  if (givenBytes.length !== storedBytes.length) return false
  return timingSafeEqual(givenBytes, storedBytes)
}

// Copied into plain objects: rows from node:sqlite have no prototype, and React refuses them.
function readLines(db: DatabaseSync, orderId: number): OrderLine[] {
  const rows = db.prepare(`
    SELECT id, product, quantity, unit_price_cents AS unitPriceCents
    FROM order_lines WHERE order_id = ? ORDER BY id
  `).all(orderId) as OrderLine[]
  return rows.map(({ id, product, quantity, unitPriceCents }) => ({ id, product, quantity, unitPriceCents }))
}

/** Marks an order packed, sent or cancelled. Only the owner can cancel. */
export function moveOrder(db: DatabaseSync, id: number, to: Status, user: User): Order {
  return transaction(db, () => {
    const order = getOrder(db, id)
    if (to === 'cancelled' && user.role !== 'owner') {
      throw new OrderError('NOT_ALLOWED', 'Only the owner can cancel an order.')
    }
    if (!canMove(order.status, to)) {
      throw new OrderError('WRONG_STATE', `Order ${id} is ${order.status}, so it can't be marked ${to}.`)
    }
    db.prepare('UPDATE orders SET status = ? WHERE id = ?').run(to, id)
    addEvent(db, id, user, `Marked ${to}`)
    return getOrder(db, id)
  })
}

/** Notes that the customer has paid. The money itself is taken outside this app. */
export function recordPayment(db: DatabaseSync, id: number, user: User): Order {
  return transaction(db, () => {
    const order = getOrder(db, id)
    if (order.paidAt) throw new OrderError('WRONG_STATE', `Order ${id} is already paid.`)
    if (order.status === 'cancelled') throw new OrderError('WRONG_STATE', `Order ${id} is cancelled.`)
    db.prepare('UPDATE orders SET paid_at = ? WHERE id = ?').run(new Date().toISOString(), id)
    addEvent(db, id, user, 'Payment recorded')
    return getOrder(db, id)
  })
}

/**
 * Notes that the whole order total has gone back to the customer. Only the owner can,
 * whatever the status, and the status stays as it is. The money moves outside this app.
 */
export function recordRefund(db: DatabaseSync, id: number, user: User): Order {
  return transaction(db, () => {
    const order = getOrder(db, id)
    // The owner check comes before the state checks so staff learn nothing about the order's payment state.
    if (user.role !== 'owner') throw new OrderError('NOT_ALLOWED', 'Only the owner can give money back.')
    if (!order.paidAt) throw new OrderError('WRONG_STATE', `Order ${id} isn't paid, so there is nothing to refund.`)
    if (order.refundedAt) throw new OrderError('WRONG_STATE', `Order ${id} is already refunded.`)
    db.prepare('UPDATE orders SET refunded_at = ? WHERE id = ?').run(new Date().toISOString(), id)
    addEvent(db, id, user, 'Refund recorded')
    return getOrder(db, id)
  })
}

function addEvent(db: DatabaseSync, orderId: number, user: User, what: string) {
  db.prepare('INSERT INTO order_events (order_id, user_name, what, happened_at) VALUES (?, ?, ?, ?)')
    .run(orderId, user.name, what, new Date().toISOString())
}
