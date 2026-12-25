import { createHash, randomBytes, timingSafeEqual } from 'node:crypto'
import type { DatabaseSync } from 'node:sqlite'
import type { User } from './auth.ts'
import { transaction } from './db.ts'
import { addEvent, getOrder, OrderError, type Order, type Status } from './orders.ts'

// No 0, O, 1, I or L: a customer copies the code from an email by eye, and those look alike.
const CODE_ALPHABET = '23456789ABCDEFGHJKMNPQRSTUVWXYZ'
// 12 characters from 31 is about 59 bits: far too many to guess, even without the rate limit.
const CODE_LENGTH = 12
// Shown as K7QM-4PZD-X2RT so it is easy to read out and type.
const CODE_GROUP_LENGTH = 4
const CODE_SEPARATOR = '-'
// A random byte is used only below this, the largest multiple of the alphabet size
// that fits in a byte, so every character is equally likely.
const UNBIASED_BYTE_LIMIT = 256 - (256 % CODE_ALPHABET.length)
// Ten honest typing mistakes in a quarter of an hour are plenty; a guesser needs billions.
const MAX_FAILURES = 10
const FAILURE_WINDOW_MS = 15 * 60 * 1000
// Failures are counted per order number, unknown numbers too, so the limit table has a row per
// number tried. Capping the number keeps that table small; the desk is decades from this many orders.
const MAX_ORDER_ID = 99_999_999
// A code is 14 characters with its dashes; 32 leaves room for spaces, and refuses a huge body
// before it is normalised or hashed.
const MAX_CODE_INPUT_LENGTH = 32
// Compared against when an order has no code, so a missing order or code takes as long as a wrong one.
const NO_HASH = Buffer.alloc(32)

/** The answer to a lookup without a usable order number or code. */
export const BAD_LOOKUP_MESSAGE = 'Type the order number and the lookup code.'
const NOT_FOUND_MESSAGE = "We couldn't find an order with that number and code."
const TOO_MANY_MESSAGE = 'Too many tries. Please wait a few minutes.'

/** How a customer sees whether the order is paid. */
export type PaidState = 'paid' | 'unpaid' | 'refunded'
export type PublicOrderLine = { product: string; quantity: number; unitPriceCents: number }

/** What a customer may see of an order: no history, no names, no address. */
export type PublicOrder = {
  id: number
  placedAt: string
  status: Status
  paid: PaidState
  lines: PublicOrderLine[]
  totalCents: number
}

function hashCode(normalisedCode: string): Buffer {
  return createHash('sha256').update(normalisedCode).digest()
}

/** The code as stored and compared: capitals, without dashes or spaces. */
function normaliseCode(code: string): string {
  return code.toUpperCase().replace(/[\s-]/g, '')
}

function randomCode(): string {
  let code = ''
  while (code.length < CODE_LENGTH) {
    for (const byte of randomBytes(CODE_LENGTH)) {
      if (byte < UNBIASED_BYTE_LIMIT && code.length < CODE_LENGTH) code += CODE_ALPHABET[byte % CODE_ALPHABET.length]
    }
  }
  return code
}

function formatCode(code: string): string {
  const groups = code.match(new RegExp(`.{1,${CODE_GROUP_LENGTH}}`, 'g')) ?? []
  return groups.join(CODE_SEPARATOR)
}

/**
 * Makes a new lookup code for an order and returns it with the order, the only time
 * the code is ever readable: only its hash is stored. Staff and owner may both make
 * one, and a new code replaces the old one, which stops working at once.
 */
export function makeLookupCode(db: DatabaseSync, orderId: number, user: User): { order: Order; code: string } {
  return transaction(db, () => {
    const code = randomCode()
    const result = db.prepare('UPDATE orders SET lookup_code_hash = ? WHERE id = ?').run(hashCode(code).toString('hex'), orderId)
    // getOrder throws the NOT_FOUND an unknown order should get, before a history line is added.
    if (result.changes === 0) getOrder(db, orderId)
    addEvent(db, orderId, user, 'Lookup code made')
    return { order: getOrder(db, orderId), code: formatCode(code) }
  })
}

function storedCodeHash(db: DatabaseSync, orderId: number): string | null {
  const row = db.prepare('SELECT lookup_code_hash AS lookupCodeHash FROM orders WHERE id = ?').get(orderId) as
    | { lookupCodeHash: string | null }
    | undefined
  return row?.lookupCodeHash ?? null
}

/** Whether an order has a lookup code, so the desk can warn before replacing it. */
export function hasLookupCode(db: DatabaseSync, orderId: number): boolean {
  return storedCodeHash(db, orderId) !== null
}

/** Failures for this order number in the current window, after removing every expired window. */
function countRecentFailures(db: DatabaseSync, orderId: number, now: Date): number {
  const oldestLiveStart = new Date(now.getTime() - FAILURE_WINDOW_MS).toISOString()
  db.prepare('DELETE FROM lookup_failures WHERE window_started_at <= ?').run(oldestLiveStart)
  const row = db.prepare('SELECT failures FROM lookup_failures WHERE order_id = ?').get(orderId) as
    | { failures: number }
    | undefined
  return row?.failures ?? 0
}

// Expired rows are deleted first, so a row that is still here belongs to the current window.
function recordFailure(db: DatabaseSync, orderId: number, now: Date) {
  db.prepare(`
    INSERT INTO lookup_failures (order_id, failures, window_started_at) VALUES (?, 1, ?)
    ON CONFLICT (order_id) DO UPDATE SET failures = failures + 1
  `).run(orderId, now.toISOString())
}

function isUsableLookup(orderId: number, code: string): boolean {
  return orderId >= 1 && orderId <= MAX_ORDER_ID && code.length <= MAX_CODE_INPUT_LENGTH
}

function codeMatches(db: DatabaseSync, orderId: number, code: string): boolean {
  const storedHash = storedCodeHash(db, orderId)
  // Always compare, also without a stored code, so the answer takes the same time either way.
  const same = timingSafeEqual(hashCode(normaliseCode(code)), storedHash ? Buffer.from(storedHash, 'hex') : NO_HASH)
  return same && storedHash !== null
}

function paidState(order: Order): PaidState {
  if (order.refundedAt) return 'refunded'
  return order.paidAt ? 'paid' : 'unpaid'
}

/** Built field by field, so a column added to orders later never reaches a customer by accident. */
function toPublicOrder(order: Order): PublicOrder {
  return {
    id: order.id,
    placedAt: order.placedAt,
    status: order.status,
    paid: paidState(order),
    lines: order.lines.map((line) => ({
      product: line.product,
      quantity: line.quantity,
      unitPriceCents: line.unitPriceCents,
    })),
    totalCents: order.totalCents,
  }
}

/**
 * What a customer sees of their order, given its number and lookup code. An unknown
 * order, an order without a code and a wrong code all get the same NOT_FOUND. After
 * too many failures for one order number, every lookup of it is refused for a while,
 * the right code too; unknown numbers count the same, so a refusal never shows that an
 * order exists. Reads only: a lookup never changes the order or its history.
 */
export function lookUpOrder(db: DatabaseSync, orderId: number, code: string, now = new Date()): PublicOrder {
  if (!isUsableLookup(orderId, code)) throw new OrderError('BAD_REQUEST', BAD_LOOKUP_MESSAGE)
  const found = transaction(db, () => {
    // A refused lookup is not counted, so waiting out the window always works.
    if (countRecentFailures(db, orderId, now) >= MAX_FAILURES) throw new OrderError('TOO_MANY', TOO_MANY_MESSAGE)
    if (codeMatches(db, orderId, code)) return toPublicOrder(getOrder(db, orderId))
    recordFailure(db, orderId, now)
    return null
  })
  // Thrown after the transaction, so the failure it just recorded is kept.
  if (!found) throw new OrderError('NOT_FOUND', NOT_FOUND_MESSAGE)
  return found
}
