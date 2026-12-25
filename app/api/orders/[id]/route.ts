import { getDatabase } from '@/lib/db'
import { orderRoute, readBody } from '@/lib/http'
import { isStatus, moveOrder, OrderError } from '@/lib/orders'

/** Move an order on: { "status": "packed" | "sent" | "cancelled" } */
export const PATCH = orderRoute(async (request, orderId, user) => {
  const { status } = await readBody(request)
  if (!isStatus(status)) throw new OrderError('BAD_REQUEST', 'Say which status the order should have.')
  return moveOrder(getDatabase(), orderId, status, user)
})
