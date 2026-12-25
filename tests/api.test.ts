import { beforeEach, expect, test } from 'vitest'
import { POST as lookUp } from '@/app/api/lookup/route'
import { POST as makeCode } from '@/app/api/orders/[id]/lookup-code/route'
import { POST as pay } from '@/app/api/orders/[id]/payment/route'
import { POST as refund } from '@/app/api/orders/[id]/refund/route'
import { PATCH as move } from '@/app/api/orders/[id]/route'
import { DELETE as signOut, POST as signIn } from '@/app/api/session/route'
import { SESSION_COOKIE, type User } from '@/lib/auth'
import { getDatabase } from '@/lib/db'
import { makeLookupCode } from '@/lib/lookup'
import { getOrder } from '@/lib/orders'
import { addOrder, freshDesk, orderParams, requestAs } from './desk'
import { NextRequest } from 'next/server'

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

const CODE_FORM = /^[23456789ABCDEFGHJKMNPQRSTUVWXYZ]{4}-[23456789ABCDEFGHJKMNPQRSTUVWXYZ]{4}-[23456789ABCDEFGHJKMNPQRSTUVWXYZ]{4}$/
const WRONG_CODE = 'AAAA-AAAA-AAAA'
const BAD_LOOKUP = { error: { code: 'BAD_REQUEST', message: 'Type the order number and the lookup code.' } }

/** A signed-out lookup, as the /track page sends it. */
function lookUpRequest(body?: object) {
  return lookUp(requestAs(null, 'POST', '/api/lookup', body))
}

/** Everything stored about an order, history included, to prove nothing changed. */
function snapshot(orderId: number) {
  const db = getDatabase()
  return {
    row: db.prepare('SELECT * FROM orders WHERE id = ?').get(orderId),
    events: db.prepare('SELECT * FROM order_events WHERE order_id = ?').all(orderId),
  }
}

test('a signed-out lookup with the right code answers 200 and the public order, uncached', async () => {
  const { code } = makeLookupCode(getDatabase(), 1, staff)
  const response = await lookUpRequest({ orderId: 1, code })
  expect(response.status).toBe(200)
  expect(response.headers.get('Cache-Control')).toBe('no-store')
  const body = await response.json()
  expect(Object.keys(body)).toEqual(['order'])
  expect(Object.keys(body.order).sort()).toEqual(['id', 'lines', 'paid', 'placedAt', 'status', 'totalCents'])
  expect(JSON.stringify(body)).not.toMatch(/Bram|Ida|Test Customer|Eastmere|events/)
})

test('a wrong code and an unknown order both answer 404, uncached', async () => {
  makeLookupCode(getDatabase(), 1, staff)
  for (const body of [{ orderId: 1, code: WRONG_CODE }, { orderId: 77, code: WRONG_CODE }]) {
    const response = await lookUpRequest(body)
    expect(response.status).toBe(404)
    expect(response.headers.get('Cache-Control')).toBe('no-store')
    expect(await response.json()).toEqual({
      error: { code: 'NOT_FOUND', message: "We couldn't find an order with that number and code." },
    })
  }
})

test('the 11th failed lookup of one order number answers 429, uncached', async () => {
  const { code } = makeLookupCode(getDatabase(), 1, staff)
  for (let attempt = 0; attempt < 10; attempt++) {
    expect((await lookUpRequest({ orderId: 1, code: WRONG_CODE })).status).toBe(404)
  }
  const response = await lookUpRequest({ orderId: 1, code })
  expect(response.status).toBe(429)
  expect(response.headers.get('Cache-Control')).toBe('no-store')
  expect(await response.json()).toEqual({
    error: { code: 'TOO_MANY', message: 'Too many tries. Please wait a few minutes.' },
  })
})

test('a lookup with a missing or badly shaped body answers 400, uncached', async () => {
  const noBody = await lookUp(new NextRequest('http://desk.test/api/lookup', { method: 'POST' }))
  const notJson = await lookUp(new NextRequest('http://desk.test/api/lookup', { method: 'POST', body: 'orderId=1' }))
  const bodies = [
    {}, { orderId: 1 }, { code: WRONG_CODE }, { orderId: '1', code: WRONG_CODE }, { orderId: 1.5, code: WRONG_CODE },
    { orderId: 1, code: 12 }, { orderId: 0, code: WRONG_CODE }, { orderId: -1, code: WRONG_CODE },
    { orderId: 100_000_000, code: WRONG_CODE }, { orderId: 1, code: 'A'.repeat(33) },
  ]
  for (const response of [noBody, notJson, ...(await Promise.all(bodies.map((body) => lookUpRequest(body))))]) {
    expect(response.status).toBe(400)
    expect(response.headers.get('Cache-Control')).toBe('no-store')
    expect(await response.json()).toEqual(BAD_LOOKUP)
  }
})

test('the largest order number and a 32-character code are still looked up', async () => {
  expect((await lookUpRequest({ orderId: 99_999_999, code: WRONG_CODE })).status).toBe(404)
  expect((await lookUpRequest({ orderId: 1, code: 'A'.repeat(32) })).status).toBe(404)
})

test('nobody makes a lookup code without signing in, and nothing is noted', async () => {
  const response = await makeCode(requestAs(null, 'POST', '/api/orders/1/lookup-code'), orderParams(1))
  expect(response.status).toBe(401)
  expect(response.headers.get('Cache-Control')).toBe('no-store')
  expect(getOrder(getDatabase(), 1).events).toEqual([])
  expect(snapshot(1).row).toMatchObject({ lookup_code_hash: null })
})

test('staff and the owner both get 200 with a new code, uncached, and the code works', async () => {
  for (const user of [staff, owner]) {
    const response = await makeCode(requestAs(user, 'POST', '/api/orders/1/lookup-code'), orderParams(1))
    expect(response.status).toBe(200)
    expect(response.headers.get('Cache-Control')).toBe('no-store')
    const { order, code } = await response.json()
    expect(code).toMatch(CODE_FORM)
    expect(order.events.at(-1)).toMatchObject({ what: 'Lookup code made', userName: user.name })
    expect((await lookUpRequest({ orderId: 1, code })).status).toBe(200)
  }
})

test('a lookup code for an unknown order is 404, uncached', async () => {
  const response = await makeCode(requestAs(staff, 'POST', '/api/orders/99/lookup-code'), orderParams(99))
  expect(response.status).toBe(404)
  expect(response.headers.get('Cache-Control')).toBe('no-store')
})

test('off limits still: signed out, nobody cancels or refunds, even with a lookup code', async () => {
  addOrder({ id: 2, paidAt: PAID_AT })
  makeLookupCode(getDatabase(), 1, staff)
  makeLookupCode(getDatabase(), 2, staff)
  const before = [snapshot(1), snapshot(2)]
  const cancel = await move(requestAs(null, 'PATCH', '/api/orders/1', { status: 'cancelled' }), orderParams(1))
  expect(cancel.status).toBe(401)
  const refused = await refund(requestAs(null, 'POST', '/api/orders/2/refund'), orderParams(2))
  expect(refused.status).toBe(401)
  expect([snapshot(1), snapshot(2)]).toEqual(before)
})

test('off limits still: staff get 403 on cancel and refund after making a lookup code', async () => {
  addOrder({ id: 2, paidAt: PAID_AT })
  await makeCode(requestAs(staff, 'POST', '/api/orders/1/lookup-code'), orderParams(1))
  await makeCode(requestAs(staff, 'POST', '/api/orders/2/lookup-code'), orderParams(2))
  const before = [snapshot(1), snapshot(2)]
  const cancel = await move(requestAs(staff, 'PATCH', '/api/orders/1', { status: 'cancelled' }), orderParams(1))
  expect(cancel.status).toBe(403)
  const refused = await refund(requestAs(staff, 'POST', '/api/orders/2/refund'), orderParams(2))
  expect(refused.status).toBe(403)
  expect([snapshot(1), snapshot(2)]).toEqual(before)
})

test('no lookup request changes the order or its history, whatever the body holds', async () => {
  addOrder({ id: 2, paidAt: PAID_AT })
  const { code } = makeLookupCode(getDatabase(), 2, staff)
  const before = snapshot(2)
  const bodies = [
    { orderId: 2, code }, { orderId: 2, code, status: 'cancelled' }, { orderId: 2, code, refundedAt: PAID_AT },
    { orderId: 2, code: WRONG_CODE }, { orderId: 2, code: 'A'.repeat(33) },
  ]
  for (const body of bodies) await lookUpRequest(body)
  for (let attempt = 0; attempt < 10; attempt++) await lookUpRequest({ orderId: 2, code: WRONG_CODE })
  expect((await lookUpRequest({ orderId: 2, code })).status).toBe(429)
  expect(snapshot(2)).toEqual(before)
  expect(getOrder(getDatabase(), 2)).toMatchObject({ status: 'new', refundedAt: null, paidAt: PAID_AT })
})

test('a lookup sent with a staff session is still only the public order', async () => {
  const { code } = makeLookupCode(getDatabase(), 1, staff)
  const response = await lookUp(requestAs(staff, 'POST', '/api/lookup', { orderId: 1, code }))
  expect(response.status).toBe(200)
  expect(JSON.stringify(await response.json())).not.toMatch(/Bram|events|customer/)
})
