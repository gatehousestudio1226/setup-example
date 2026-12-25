import { beforeEach, expect, test } from 'vitest'
import type { User } from '@/lib/auth'
import { getDatabase } from '@/lib/db'
import {
  findCustomerOrder, getLookupCode, getOrder, listOrders, moveOrder, OrderError, recordPayment, recordRefund,
} from '@/lib/orders'
import { addOrder, freshDesk, lookupCodeOf } from './desk'

const db = getDatabase()
let owner: User
let staff: User

beforeEach(() => {
  ({ owner, staff } = freshDesk())
})

test('adds up the items and the total', () => {
  addOrder({ id: 1 })
  expect(listOrders(db)).toMatchObject([{ id: 1, itemCount: 3, totalCents: 6000 }])
})

test('lists only the status asked for', () => {
  addOrder({ id: 1, status: 'new' })
  addOrder({ id: 2, status: 'sent' })
  expect(listOrders(db, 'sent').map((order) => order.id)).toEqual([2])
})

test('staff can pack and send an order, and the history says who did', () => {
  addOrder({ id: 1 })
  moveOrder(db, 1, 'packed', staff)
  const order = moveOrder(db, 1, 'sent', staff)
  expect(order.status).toBe('sent')
  expect(order.events.map((event) => `${event.what} by ${event.userName}`)).toEqual([
    'Marked packed by Bram', 'Marked sent by Bram',
  ])
})

test('an order cannot skip packing', () => {
  addOrder({ id: 1 })
  expect(() => moveOrder(db, 1, 'sent', owner)).toThrow("Order 1 is new, so it can't be marked sent.")
})

test('only the owner can cancel, and a sent order stays sent', () => {
  addOrder({ id: 1 })
  addOrder({ id: 2, status: 'sent' })
  expect(() => moveOrder(db, 1, 'cancelled', staff)).toThrow('Only the owner can cancel an order.')
  expect(moveOrder(db, 1, 'cancelled', owner).status).toBe('cancelled')
  expect(() => moveOrder(db, 2, 'cancelled', owner)).toThrow("Order 2 is sent, so it can't be marked cancelled.")
})

test('a payment is recorded once, and never on a cancelled order', () => {
  addOrder({ id: 1 })
  addOrder({ id: 2, status: 'cancelled' })
  expect(recordPayment(db, 1, staff).paidAt).not.toBeNull()
  expect(() => recordPayment(db, 1, staff)).toThrow('Order 1 is already paid.')
  expect(() => recordPayment(db, 2, staff)).toThrow('Order 2 is cancelled.')
  expect(getOrder(db, 2).paidAt).toBeNull()
})

const PAID_AT = '2026-12-02T09:00:00Z'

/** The OrderError an action throws, so a test can check its code as well as its sentence. */
function orderErrorOf(action: () => unknown): OrderError {
  try {
    action()
  } catch (error) {
    if (error instanceof OrderError) return error
    throw error
  }
  throw new Error('Expected an OrderError, but nothing was thrown.')
}

test('the owner refunds a paid order, and its status stays as it was', () => {
  addOrder({ id: 1, status: 'packed', paidAt: PAID_AT })
  const order = recordRefund(db, 1, owner)
  expect(order.refundedAt).toEqual(expect.any(String))
  expect(order.status).toBe('packed')
  expect(order.paidAt).toBe(PAID_AT)
  expect(getOrder(db, 1).refundedAt).toBe(order.refundedAt)
})

test('a paid cancelled order and a paid sent order can both be refunded', () => {
  addOrder({ id: 1, status: 'cancelled', paidAt: PAID_AT })
  addOrder({ id: 2, status: 'sent', paidAt: PAID_AT })
  expect(recordRefund(db, 1, owner)).toMatchObject({ status: 'cancelled', refundedAt: expect.any(String) })
  expect(recordRefund(db, 2, owner)).toMatchObject({ status: 'sent', refundedAt: expect.any(String) })
})

test('a refund adds a history line that says the owner did it', () => {
  addOrder({ id: 1, paidAt: PAID_AT })
  const order = recordRefund(db, 1, owner)
  expect(order.events.map((event) => `${event.what} by ${event.userName}`)).toEqual(['Refund recorded by Ida'])
})

test('an unpaid order cannot be refunded', () => {
  addOrder({ id: 1 })
  const error = orderErrorOf(() => recordRefund(db, 1, owner))
  expect(error.code).toBe('WRONG_STATE')
  expect(error.message).toBe("Order 1 isn't paid, so there is nothing to refund.")
  expect(getOrder(db, 1).refundedAt).toBeNull()
})

test('an order is refunded only once', () => {
  addOrder({ id: 1, paidAt: PAID_AT })
  const firstRefundAt = recordRefund(db, 1, owner).refundedAt
  const error = orderErrorOf(() => recordRefund(db, 1, owner))
  expect(error.code).toBe('WRONG_STATE')
  expect(error.message).toBe('Order 1 is already refunded.')
  const order = getOrder(db, 1)
  expect(order.refundedAt).toBe(firstRefundAt)
  expect(order.events.map((event) => event.what)).toEqual(['Refund recorded'])
})

test('staff cannot refund, and the order and its history stay as they were', () => {
  addOrder({ id: 1, status: 'sent', paidAt: PAID_AT })
  const error = orderErrorOf(() => recordRefund(db, 1, staff))
  expect(error.code).toBe('NOT_ALLOWED')
  expect(error.message).toBe('Only the owner can give money back.')
  const order = getOrder(db, 1)
  expect(order.refundedAt).toBeNull()
  expect(order.events).toEqual([])
})

test('staff are refused on an unpaid order too, before any state check', () => {
  addOrder({ id: 1 })
  expect(orderErrorOf(() => recordRefund(db, 1, staff)).code).toBe('NOT_ALLOWED')
})

test('a refund of an unknown order is NOT_FOUND, for the owner and for staff', () => {
  expect(orderErrorOf(() => recordRefund(db, 99, owner)).code).toBe('NOT_FOUND')
  expect(orderErrorOf(() => recordRefund(db, 99, staff)).code).toBe('NOT_FOUND')
})

const HEX_CODE = /^[0-9a-f]{24}$/
const CUSTOMER_MISS = "We couldn't find that order."

function customerMiss(id: number, code: string): OrderError {
  try {
    findCustomerOrder(db, id, code)
  } catch (error) {
    if (error instanceof OrderError) return error
    throw error
  }
  throw new Error(`findCustomerOrder(${id}, ${JSON.stringify(code)}) found an order`)
}

test('an order inserted without a lookup code, as the website does it, gets one', () => {
  db.prepare("INSERT INTO orders (id, customer, town, placed_at) VALUES (7, 'Web Customer', 'Eastmere', '2026-12-01T10:00:00Z')").run()
  expect(lookupCodeOf(7)).toMatch(HEX_CODE)
})

test('two orders get different lookup codes', () => {
  addOrder({ id: 1 })
  addOrder({ id: 2 })
  expect(lookupCodeOf(1)).toMatch(HEX_CODE)
  expect(lookupCodeOf(2)).toMatch(HEX_CODE)
  expect(lookupCodeOf(1)).not.toBe(lookupCodeOf(2))
})

test('getLookupCode gives the code the order has, and NOT_FOUND for an unknown order', () => {
  addOrder({ id: 1 })
  expect(getLookupCode(db, 1)).toBe(lookupCodeOf(1))
  expect(() => getLookupCode(db, 99)).toThrow(expect.objectContaining({ code: 'NOT_FOUND' }))
})

test('the right code shows the customer their order, and nothing personal', () => {
  addOrder({ id: 1, paidAt: '2026-12-02T09:00:00Z' })
  moveOrder(db, 1, 'packed', staff)
  const order = findCustomerOrder(db, 1, lookupCodeOf(1))
  expect(Object.keys(order).sort()).toEqual(['id', 'lines', 'paidAt', 'placedAt', 'refundedAt', 'status', 'totalCents'])
  expect(order).toMatchObject({
    id: 1, status: 'packed', placedAt: '2026-12-01T10:00:00Z', paidAt: '2026-12-02T09:00:00Z', refundedAt: null,
    totalCents: 6000,
  })
  expect(order.lines.map((line) => [line.product, line.quantity, line.unitPriceCents])).toEqual([
    ['Speckled mug', 2, 1800], ['Small jug', 1, 2400],
  ])
  expect(JSON.stringify(order)).not.toMatch(/Test Customer|Eastmere|Bram|lookup/i)
})

test('every miss is the same NOT_FOUND, so a stranger learns nothing', () => {
  addOrder({ id: 1 })
  addOrder({ id: 2 })
  const code = lookupCodeOf(1)
  const lastCharacter = code.endsWith('0') ? '1' : '0'
  const misses = [
    customerMiss(1, code.slice(0, -1) + lastCharacter),
    customerMiss(1, code.slice(0, -1)),
    customerMiss(1, code + '0'),
    customerMiss(1, ''),
    customerMiss(1, code.toUpperCase()),
    customerMiss(2, code),
    customerMiss(99, code),
    customerMiss(Number.NaN, code),
  ]
  for (const miss of misses) {
    expect(miss.code).toBe('NOT_FOUND')
    expect(miss.message).toBe(CUSTOMER_MISS)
  }
})

test('a customer lookup changes nothing in the order or its history', () => {
  addOrder({ id: 1 })
  moveOrder(db, 1, 'packed', staff)
  const rowBefore = { ...db.prepare('SELECT * FROM orders WHERE id = 1').get() }
  const desk = getOrder(db, 1)
  findCustomerOrder(db, 1, lookupCodeOf(1))
  customerMiss(1, 'wrong')
  expect({ ...db.prepare('SELECT * FROM orders WHERE id = 1').get() }).toEqual(rowBefore)
  expect(getOrder(db, 1)).toEqual(desk)
})
