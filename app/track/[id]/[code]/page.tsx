import type { Metadata } from 'next'
import { notFound } from 'next/navigation'
import { cache } from 'react'
import { getDatabase } from '@/lib/db'
import { formatCents, formatDay } from '@/lib/format'
import { findCustomerOrder, OrderError, type CustomerOrder, type Status } from '@/lib/orders'

// Written for a customer, not for the desk, so it says what the status means for them.
const CUSTOMER_STATUS: Record<Status, string> = {
  new: 'Received',
  packed: 'Packed, ready to go out',
  sent: 'Sent',
  cancelled: 'Cancelled',
}

// The link carries the private code, so it must not reach search engines or other sites.
const PRIVATE_PAGE: Metadata = {
  robots: { index: false, follow: false },
  referrer: 'no-referrer',
}

// Cached per request: generateMetadata and the page share one lookup.
const lookUpOrder = cache((id: string, code: string): CustomerOrder | null => {
  try {
    return findCustomerOrder(getDatabase(), Number(id), code)
  } catch (error) {
    if (error instanceof OrderError) return null
    throw error
  }
})

/** Title and privacy settings for the customer page. The code never goes in the title. */
export async function generateMetadata({ params }: PageProps<'/track/[id]/[code]'>): Promise<Metadata> {
  const { id, code } = await params
  const order = lookUpOrder(id, code)
  // Same title for every miss, so it can't tell a stranger which order numbers exist.
  const title = order ? `Your order #${order.id}` : 'Order not found'
  return { ...PRIVATE_PAGE, title: { absolute: title } }
}

function paymentSentence({ paidAt, refundedAt }: CustomerOrder): string {
  if (!paidAt) return 'Not paid yet'
  if (refundedAt) return `Paid ${formatDay(paidAt)}, refunded ${formatDay(refundedAt)}`
  return `Paid ${formatDay(paidAt)}`
}

/** The public, read-only view of one order, opened with the link the desk gives a customer. */
export default async function TrackOrderPage({ params }: PageProps<'/track/[id]/[code]'>) {
  const { id, code } = await params
  const order = lookUpOrder(id, code)
  if (!order) notFound()

  return (
    <main className="track">
      <h1>Your order #{order.id}</h1>
      <p><span className={`badge track-status ${order.status}`}>{CUSTOMER_STATUS[order.status]}</span></p>
      <dl className="track-facts">
        <div><dt>Placed</dt><dd>{formatDay(order.placedAt)}</dd></div>
        <div><dt>Payment</dt><dd>{paymentSentence(order)}</dd></div>
      </dl>

      <h2>Items</h2>
      <div className="table-box">
        <table className="track-items">
          <thead>
            <tr>
              <th>Product</th>
              <th className="number">Qty</th>
              <th className="number">Total</th>
            </tr>
          </thead>
          <tbody>
            {order.lines.map((line) => (
              <tr key={line.id}>
                <td>
                  {line.product}
                  <span className="quiet track-each">{formatCents(line.unitPriceCents)} each</span>
                </td>
                <td className="number">{line.quantity}</td>
                <td className="number">{formatCents(line.quantity * line.unitPriceCents)}</td>
              </tr>
            ))}
          </tbody>
          <tfoot>
            <tr><th colSpan={2}>Order total</th><td className="number">{formatCents(order.totalCents)}</td></tr>
          </tfoot>
        </table>
      </div>
    </main>
  )
}
