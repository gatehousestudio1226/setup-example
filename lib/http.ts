import { NextResponse, type NextRequest } from 'next/server'
import { findSession, SESSION_COOKIE, type User } from './auth.ts'
import { getDatabase } from './db.ts'
import { OrderError, type Order, type OrderErrorCode } from './orders.ts'

const HTTP_STATUS: Record<OrderErrorCode, number> = {
  BAD_REQUEST: 400,
  NOT_ALLOWED: 403,
  NOT_FOUND: 404,
  WRONG_STATE: 409,
}

type OrderAction = (request: NextRequest, orderId: number, user: User) => Order | Promise<Order>
type OrderContext = { params: Promise<{ id: string }> }

export function errorResponse(status: number, code: string, message: string) {
  return NextResponse.json({ error: { code, message } }, { status })
}

/** The JSON body of a request, or an empty object when there is none worth reading. */
export async function readBody(request: NextRequest): Promise<Record<string, unknown>> {
  const body: unknown = await request.json().catch(() => null)
  return body && typeof body === 'object' ? (body as Record<string, unknown>) : {}
}

/**
 * Wraps every route under /api/orders/[id]: it wants a signed-in user, answers
 * with the changed order, and turns an OrderError into a JSON error.
 */
export function orderRoute(action: OrderAction) {
  return async (request: NextRequest, context: OrderContext) => {
    const user = findSession(getDatabase(), request.cookies.get(SESSION_COOKIE)?.value)
    if (!user) return errorResponse(401, 'SIGN_IN', 'Sign in first.')
    try {
      const orderId = Number((await context.params).id)
      return NextResponse.json({ order: await action(request, orderId, user) })
    } catch (error) {
      if (error instanceof OrderError) return errorResponse(HTTP_STATUS[error.code], error.code, error.message)
      throw error
    }
  }
}
