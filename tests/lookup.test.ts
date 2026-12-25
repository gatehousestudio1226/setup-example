import { createHash } from 'node:crypto'
import { beforeEach, expect, test } from 'vitest'
import type { User } from '@/lib/auth'
import { getDatabase } from '@/lib/db'
import { lookUpOrder, makeLookupCode } from '@/lib/lookup'
import { getOrder, OrderError } from '@/lib/orders'
import { addOrder, freshDesk } from './desk'

const db = getDatabase()
let owner: User
let staff: User

const CODE_FORM = /^[23456789ABCDEFGHJKMNPQRSTUVWXYZ]{4}-[23456789ABCDEFGHJKMNPQRSTUVWXYZ]{4}-[23456789ABCDEFGHJKMNPQRSTUVWXYZ]{4}$/
// Well formed, but not one this desk made: a made code matching it is a 1 in 2^59 chance.
const WRONG_CODE = 'AAAA-AAAA-AAAA'
const NOT_FOUND = { code: 'NOT_FOUND', message: "We couldn't find an order with that number and code." }
const TOO_MANY = { code: 'TOO_MANY', message: 'Too many tries. Please wait a few minutes.' }
const NOW = new Date('2026-12-25T12:00:00Z')
const MINUTE = 60 * 1000
const FAILURES_ALLOWED = 10

/** What addOrder({ id: 1 }) should look like to a customer, written out by hand. */
const PUBLIC_ORDER_1 = {
  id: 1,
  placedAt: '2026-12-01T10:00:00Z',
  status: 'new',
  paid: 'unpaid',
  lines: [
    { product: 'Speckled mug', quantity: 2, unitPriceCents: 1800 },
    { product: 'Small jug', quantity: 1, unitPriceCents: 2400 },
  ],
  totalCents: 6000,
}

beforeEach(() => {
  ({ owner, staff } = freshDesk())
})

/** The OrderError an action throws, as plain values. */
function refusal(action: () => unknown): { code: string; message: string } {
  try {
    action()
  } catch (error) {
    if (error instanceof OrderError) return { code: error.code, message: error.message }
    throw error
  }
  throw new Error('expected an OrderError, but nothing was thrown')
}

function failTimes(orderId: number, times: number, at = NOW) {
  for (let attempt = 0; attempt < times; attempt++) {
    expect(refusal(() => lookUpOrder(db, orderId, WRONG_CODE, at))).toEqual(NOT_FOUND)
  }
}

function storedRow(orderId: number) {
  return db.prepare('SELECT * FROM orders WHERE id = ?').get(orderId) as Record<string, unknown>
}

function eventCount(): number {
  return (db.prepare('SELECT COUNT(*) AS count FROM order_events').get() as { count: number }).count
}

test('the right code gives the public order and nothing else', () => {
  addOrder({ id: 1 })
  const { code } = makeLookupCode(db, 1, staff)
  const found = lookUpOrder(db, 1, code, NOW)
  expect(found).toStrictEqual(PUBLIC_ORDER_1)
  const json = JSON.stringify(found)
  for (const secret of ['events', 'customer', 'town', 'Test Customer', 'Eastmere', 'Bram', 'Ida', 'Lookup code made', 'lookup']) {
    expect(json).not.toContain(secret)
  }
})

test('paid, refunded and cancelled orders show as such', () => {
  addOrder({ id: 1, paidAt: '2026-12-02T09:00:00Z' })
  addOrder({ id: 2, status: 'cancelled', paidAt: '2026-12-02T09:00:00Z', refundedAt: '2026-12-03T09:00:00Z' })
  const first = makeLookupCode(db, 1, staff).code
  const second = makeLookupCode(db, 2, owner).code
  expect(lookUpOrder(db, 1, first, NOW)).toMatchObject({ status: 'new', paid: 'paid' })
  expect(lookUpOrder(db, 2, second, NOW)).toMatchObject({ status: 'cancelled', paid: 'refunded' })
})

test('a code made is in XXXX-XXXX-XXXX form, from the alphabet without look-alikes', () => {
  addOrder({ id: 1 })
  for (let attempt = 0; attempt < 20; attempt++) expect(makeLookupCode(db, 1, staff).code).toMatch(CODE_FORM)
})

test('the code works in lower case, without dashes and with spaces', () => {
  addOrder({ id: 1 })
  const { code } = makeLookupCode(db, 1, staff)
  const plain = code.replaceAll('-', '')
  for (const typed of [code.toLowerCase(), plain, plain.toLowerCase(), code.replaceAll('-', ' '), ` ${code} `]) {
    expect(lookUpOrder(db, 1, typed, NOW).id).toBe(1)
  }
})

test('a wrong code, an unknown order and an order without a code get the same answer', () => {
  addOrder({ id: 1 })
  addOrder({ id: 2 })
  const { code } = makeLookupCode(db, 1, staff)
  expect(refusal(() => lookUpOrder(db, 1, WRONG_CODE, NOW))).toEqual(NOT_FOUND)
  expect(refusal(() => lookUpOrder(db, 99, code, NOW))).toEqual(NOT_FOUND)
  expect(refusal(() => lookUpOrder(db, 2, code, NOW))).toEqual(NOT_FOUND)
  expect(refusal(() => lookUpOrder(db, 2, '', NOW))).toEqual(NOT_FOUND)
})

test('a new code stops the old one at once', () => {
  addOrder({ id: 1 })
  const old = makeLookupCode(db, 1, staff).code
  const fresh = makeLookupCode(db, 1, owner).code
  expect(fresh).not.toBe(old)
  expect(refusal(() => lookUpOrder(db, 1, old, NOW))).toEqual(NOT_FOUND)
  expect(lookUpOrder(db, 1, fresh, NOW).id).toBe(1)
})

test('the 11th failure on one order number is refused, even with the right code', () => {
  addOrder({ id: 1 })
  const { code } = makeLookupCode(db, 1, staff)
  failTimes(1, FAILURES_ALLOWED)
  expect(refusal(() => lookUpOrder(db, 1, WRONG_CODE, NOW))).toEqual(TOO_MANY)
  expect(refusal(() => lookUpOrder(db, 1, code, NOW))).toEqual(TOO_MANY)
})

test('ten failures leave the right code working', () => {
  addOrder({ id: 1 })
  const { code } = makeLookupCode(db, 1, staff)
  failTimes(1, FAILURES_ALLOWED - 1)
  expect(lookUpOrder(db, 1, code, NOW).id).toBe(1)
})

test('failures on one order number do not lock another', () => {
  addOrder({ id: 1 })
  addOrder({ id: 2 })
  const { code } = makeLookupCode(db, 2, staff)
  failTimes(1, FAILURES_ALLOWED)
  expect(refusal(() => lookUpOrder(db, 1, WRONG_CODE, NOW))).toEqual(TOO_MANY)
  expect(lookUpOrder(db, 2, code, NOW).id).toBe(2)
  expect(refusal(() => lookUpOrder(db, 3, WRONG_CODE, NOW))).toEqual(NOT_FOUND)
})

test('an unknown order number gets the same ten NOT_FOUND, then TOO_MANY', () => {
  failTimes(4242, FAILURES_ALLOWED)
  expect(refusal(() => lookUpOrder(db, 4242, WRONG_CODE, NOW))).toEqual(TOO_MANY)
})

test('a refused lookup is not counted, so the window is not stretched', () => {
  addOrder({ id: 1 })
  const { code } = makeLookupCode(db, 1, staff)
  failTimes(1, FAILURES_ALLOWED)
  const later = new Date(NOW.getTime() + 14 * MINUTE)
  for (let attempt = 0; attempt < 5; attempt++) expect(refusal(() => lookUpOrder(db, 1, WRONG_CODE, later))).toEqual(TOO_MANY)
  const row = db.prepare('SELECT failures FROM lookup_failures WHERE order_id = 1').get() as { failures: number }
  expect(row.failures).toBe(FAILURES_ALLOWED)
  expect(lookUpOrder(db, 1, code, new Date(NOW.getTime() + 15 * MINUTE)).id).toBe(1)
})

test('after the 15-minute window the order can be looked up again', () => {
  addOrder({ id: 1 })
  const { code } = makeLookupCode(db, 1, staff)
  failTimes(1, FAILURES_ALLOWED)
  const justBefore = new Date(NOW.getTime() + 15 * MINUTE - 1)
  expect(refusal(() => lookUpOrder(db, 1, code, justBefore))).toEqual(TOO_MANY)
  const after = new Date(NOW.getTime() + 15 * MINUTE)
  expect(lookUpOrder(db, 1, code, after).id).toBe(1)
  // A fresh window: ten more failures are allowed before the next refusal.
  failTimes(1, FAILURES_ALLOWED, after)
  expect(refusal(() => lookUpOrder(db, 1, code, after))).toEqual(TOO_MANY)
})

test('a lookup changes neither the order nor its history', () => {
  addOrder({ id: 1 })
  const { code } = makeLookupCode(db, 1, staff)
  const before = getOrder(db, 1)
  const rowBefore = storedRow(1)
  lookUpOrder(db, 1, code, NOW)
  failTimes(1, FAILURES_ALLOWED)
  refusal(() => lookUpOrder(db, 1, code, NOW))
  expect(getOrder(db, 1)).toStrictEqual(before)
  expect(storedRow(1)).toStrictEqual(rowBefore)
})

test('making a code adds "Lookup code made" with who did it', () => {
  addOrder({ id: 1 })
  const { order } = makeLookupCode(db, 1, staff)
  expect(order.events.map((event) => `${event.what} by ${event.userName}`)).toEqual(['Lookup code made by Bram'])
  expect(getOrder(db, 1).events).toHaveLength(1)
})

test('only a hash of the code is stored, never the code itself', () => {
  addOrder({ id: 1 })
  const { code } = makeLookupCode(db, 1, staff)
  const plain = code.replaceAll('-', '')
  const row = JSON.stringify(storedRow(1))
  expect(row).not.toContain(code)
  expect(row).not.toContain(plain)
  expect(row).not.toContain(plain.toLowerCase())
  expect(storedRow(1).lookup_code_hash).toBe(createHash('sha256').update(plain).digest('hex'))
  const allEvents = JSON.stringify(db.prepare('SELECT * FROM order_events').all())
  expect(allEvents).not.toContain(plain)
})

test('a code for an unknown order is NOT_FOUND, and no history line is added', () => {
  addOrder({ id: 1 })
  expect(refusal(() => makeLookupCode(db, 99, staff)).code).toBe('NOT_FOUND')
  expect(eventCount()).toBe(0)
})

test('an order number out of range or a code too long is a bad request, and not counted', () => {
  addOrder({ id: 1 })
  const bad = { code: 'BAD_REQUEST', message: 'Type the order number and the lookup code.' }
  expect(refusal(() => lookUpOrder(db, 0, WRONG_CODE, NOW))).toEqual(bad)
  expect(refusal(() => lookUpOrder(db, 100_000_000, WRONG_CODE, NOW))).toEqual(bad)
  expect(refusal(() => lookUpOrder(db, 1, 'A'.repeat(33), NOW))).toEqual(bad)
  expect(db.prepare('SELECT COUNT(*) AS count FROM lookup_failures').get()).toEqual({ count: 0 })
})
