import { NextResponse, type NextRequest } from 'next/server'
import { findSession, SESSION_COOKIE, type User } from './auth.ts'
import { getDatabase } from './db.ts'
import { OrderError, type Order, type OrderErrorCode } from './orders.ts'

const HTTP_STATUS: Record<OrderErrorCode, number> = {
  BAD_REQUEST: 400,
  NOT_ALLOWED: 403,
  NOT_FOUND: 404,
  WRONG_STATE: 409,
  TOO_MANY: 429,
}

type OrderReply = { order: Order }
type OrderAction = (request: NextRequest, orderId: number, user: User) => Order | Promise<Order>
type OrderReplyAction<Reply extends OrderReply> =
  (request: NextRequest, orderId: number, user: User) => Reply | Promise<Reply>
type OrderContext = { params: Promise<{ id: string }> }

export function errorResponse(status: number, code: string, message: string) {
  return NextResponse.json({ error: { code, message } }, { status })
}

/** The JSON body of a request, or an empty object when there is none worth reading. */
export async function readBody(request: NextRequest): Promise<Record<string, unknown>> {
  const body: unknown = await request.json().catch(() => null)
  return body && typeof body === 'object' ? (body as Record<string, unknown>) : {}
}

/** The JSON error answer for a rule of the desk that said no. */
export function orderErrorResponse(error: OrderError) {
  return errorResponse(HTTP_STATUS[error.code], error.code, error.message)
}

/**
 * Wraps a route so no browser or proxy keeps its answers, errors included:
 * they can hold a lookup code or what a customer may see of an order.
 */
export function noStore<Args extends unknown[]>(handler: (...args: Args) => Response | Promise<Response>) {
  return async (...args: Args) => {
    const response = await handler(...args)
    response.headers.set('Cache-Control', 'no-store')
    return response
  }
}

/**
 * Wraps every route under /api/orders/[id]: it wants a signed-in user, answers
 * with the changed order, and turns an OrderError into a JSON error.
 */
export function orderRoute(action: OrderAction) {
  return orderReplyRoute(async (request, orderId, user) => ({ order: await action(request, orderId, user) }))
}

/**
 * Like orderRoute, for a route that answers more than the order: the action
 * returns the whole reply, which always holds the order.
 */
export function orderReplyRoute<Reply extends OrderReply>(action: OrderReplyAction<Reply>) {
  return async (request: NextRequest, context: OrderContext) => {
    const user = findSession(getDatabase(), request.cookies.get(SESSION_COOKIE)?.value)
    if (!user) return errorResponse(401, 'SIGN_IN', 'Sign in first.')
    try {
      const orderId = Number((await context.params).id)
      return NextResponse.json(await action(request, orderId, user))
    } catch (error) {
      if (error instanceof OrderError) return orderErrorResponse(error)
      throw error
    }
  }
}
