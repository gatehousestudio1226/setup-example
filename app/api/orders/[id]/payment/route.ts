import { getDatabase } from '@/lib/db'
import { orderRoute } from '@/lib/http'
import { recordPayment } from '@/lib/orders'

/** Note that an order has been paid. No body. */
export const POST = orderRoute((_request, orderId, user) => recordPayment(getDatabase(), orderId, user))
