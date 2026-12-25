import { getDatabase } from '@/lib/db'
import { noStore, orderReplyRoute } from '@/lib/http'
import { makeLookupCode } from '@/lib/lookup'

/** Staff or the owner make a new lookup code to send the customer. No body. Answers { order, code }. */
export const POST = noStore(orderReplyRoute((_request, orderId, user) => makeLookupCode(getDatabase(), orderId, user)))
