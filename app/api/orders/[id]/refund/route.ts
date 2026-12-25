import { getDatabase } from '@/lib/db'
import { orderRoute } from '@/lib/http'
import { recordRefund } from '@/lib/orders'

/** The owner's browser notes that a paid order's whole total went back. No body. */
export const POST = orderRoute((_request, orderId, user) => recordRefund(getDatabase(), orderId, user))
