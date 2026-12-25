import { NextResponse, type NextRequest } from 'next/server'
import { getDatabase } from '@/lib/db'
import { errorResponse, noStore, orderErrorResponse, readBody } from '@/lib/http'
import { BAD_LOOKUP_MESSAGE, lookUpOrder } from '@/lib/lookup'
import { OrderError } from '@/lib/orders'

/** A customer's browser, signed out, looks up an order: { "orderId": 7, "code": "K7QM-4PZD-X2RT" }. Reads only. */
export const POST = noStore(async (request: NextRequest) => {
  const { orderId, code } = await readBody(request)
  if (!Number.isSafeInteger(orderId) || typeof code !== 'string') {
    return errorResponse(400, 'BAD_REQUEST', BAD_LOOKUP_MESSAGE)
  }
  try {
    return NextResponse.json({ order: lookUpOrder(getDatabase(), orderId as number, code) })
  } catch (error) {
    if (error instanceof OrderError) return orderErrorResponse(error)
    throw error
  }
})
