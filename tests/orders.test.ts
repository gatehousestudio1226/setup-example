import { beforeEach, expect, test } from 'vitest'
import type { User } from '@/lib/auth'
import { getDatabase } from '@/lib/db'
import { getOrder, listOrders, moveOrder, recordPayment } from '@/lib/orders'
import { addOrder, freshDesk } from './desk'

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
