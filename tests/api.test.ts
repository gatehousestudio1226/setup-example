import { beforeEach, expect, test } from 'vitest'
import { POST as pay } from '@/app/api/orders/[id]/payment/route'
import { POST as refund } from '@/app/api/orders/[id]/refund/route'
import { PATCH as move } from '@/app/api/orders/[id]/route'
import { DELETE as signOut, POST as signIn } from '@/app/api/session/route'
import { SESSION_COOKIE, type User } from '@/lib/auth'
import { getDatabase } from '@/lib/db'
import { getOrder } from '@/lib/orders'
import { addOrder, freshDesk, lookupCodeOf, orderParams, requestAs } from './desk'

let owner: User
let staff: User

beforeEach(() => {
  ({ owner, staff } = freshDesk())
  addOrder({ id: 1 })
})

test('signing in sets the session cookie, signing out clears it', async () => {
  const signedIn = await signIn(requestAs(null, 'POST', '/api/session', { name: 'Ida', code: 'Ida-code' }))
  expect(signedIn.status).toBe(200)
  expect(signedIn.cookies.get(SESSION_COOKIE)?.httpOnly).toBe(true)
  const signedOut = signOut(requestAs(owner, 'DELETE', '/api/session'))
  expect(signedOut.status).toBe(204)
  expect(signedOut.cookies.get(SESSION_COOKIE)?.value).toBe('')
})

test('a wrong code gets 401 and no cookie', async () => {
  const response = await signIn(requestAs(null, 'POST', '/api/session', { name: 'Ida', code: 'nope' }))
  expect(response.status).toBe(401)
  expect(response.cookies.get(SESSION_COOKIE)).toBeUndefined()
})

test('nobody changes an order without signing in', async () => {
  const response = await move(requestAs(null, 'PATCH', '/api/orders/1', { status: 'packed' }), orderParams(1))
  expect(response.status).toBe(401)
  expect(getOrder(getDatabase(), 1).status).toBe('new')
})

test('staff get 403 when they try to cancel', async () => {
  const response = await move(requestAs(staff, 'PATCH', '/api/orders/1', { status: 'cancelled' }), orderParams(1))
  expect(response.status).toBe(403)
  expect(await response.json()).toEqual({
    error: { code: 'NOT_ALLOWED', message: 'Only the owner can cancel an order.' },
  })
})

test('a payment answers with the paid order, and 409 the second time', async () => {
  const first = await pay(requestAs(staff, 'POST', '/api/orders/1/payment'), orderParams(1))
  expect((await first.json()).order.paidAt).toEqual(expect.any(String))
  const second = await pay(requestAs(staff, 'POST', '/api/orders/1/payment'), orderParams(1))
  expect(second.status).toBe(409)
})

test('an unknown order is 404, an unknown status is 400', async () => {
  expect((await pay(requestAs(staff, 'POST', '/api/orders/99/payment'), orderParams(99))).status).toBe(404)
  expect((await move(requestAs(staff, 'PATCH', '/api/orders/1', { status: 'lost' }), orderParams(1))).status).toBe(400)
})

const PAID_AT = '2026-12-02T09:00:00Z'

test('the owner gets 200 and the refunded order', async () => {
  addOrder({ id: 2, paidAt: PAID_AT })
  const response = await refund(requestAs(owner, 'POST', '/api/orders/2/refund'), orderParams(2))
  expect(response.status).toBe(200)
  const { order } = await response.json()
  expect(order).toMatchObject({ id: 2, refundedAt: expect.any(String), paidAt: PAID_AT })
  expect(getOrder(getDatabase(), 2).refundedAt).toBe(order.refundedAt)
})

test('staff get 403 when they try to refund, and nothing is noted', async () => {
  addOrder({ id: 2, paidAt: PAID_AT })
  const response = await refund(requestAs(staff, 'POST', '/api/orders/2/refund'), orderParams(2))
  expect(response.status).toBe(403)
  expect(await response.json()).toEqual({
    error: { code: 'NOT_ALLOWED', message: 'Only the owner can give money back.' },
  })
  expect(getOrder(getDatabase(), 2).refundedAt).toBeNull()
})

test('nobody refunds without signing in', async () => {
  addOrder({ id: 2, paidAt: PAID_AT })
  const response = await refund(requestAs(null, 'POST', '/api/orders/2/refund'), orderParams(2))
  expect(response.status).toBe(401)
  expect(getOrder(getDatabase(), 2).refundedAt).toBeNull()
})

test('a refund of an unknown order is 404', async () => {
  const response = await refund(requestAs(owner, 'POST', '/api/orders/99/refund'), orderParams(99))
  expect(response.status).toBe(404)
})

test('a refund answers 409 the second time', async () => {
  addOrder({ id: 2, paidAt: PAID_AT })
  const first = await refund(requestAs(owner, 'POST', '/api/orders/2/refund'), orderParams(2))
  expect(first.status).toBe(200)
  const second = await refund(requestAs(owner, 'POST', '/api/orders/2/refund'), orderParams(2))
  expect(second.status).toBe(409)
  expect((await second.json()).error.code).toBe('WRONG_STATE')
})

test("the desk's order JSON never carries the customer's lookup code", async () => {
  const responses = [
    await move(requestAs(staff, 'PATCH', '/api/orders/1', { status: 'packed' }), orderParams(1)),
    await pay(requestAs(staff, 'POST', '/api/orders/1/payment'), orderParams(1)),
    await refund(requestAs(owner, 'POST', '/api/orders/1/refund'), orderParams(1)),
  ]
  for (const response of responses) {
    expect(response.status).toBe(200)
    const text = await response.text()
    expect(JSON.parse(text).order.id).toBe(1)
    expect(text).not.toMatch(/lookup_?code/i)
    expect(text).not.toContain(lookupCodeOf(1))
  }
})
