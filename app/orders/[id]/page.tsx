import type { Metadata } from 'next'
import Link from 'next/link'
import { headers } from 'next/headers'
import { notFound } from 'next/navigation'
import { Desk } from '@/components/Desk'
import { OrderActions } from '@/components/OrderActions'
import { StatusBadge } from '@/components/StatusBadge'
import { getDatabase } from '@/lib/db'
import { formatCents, formatDay, formatDayAndTime } from '@/lib/format'
import { getLookupCode, getOrder, OrderError, type Order } from '@/lib/orders'
import { requireUser } from '@/lib/session'

export async function generateMetadata({ params }: PageProps<'/orders/[id]'>): Promise<Metadata> {
  return { title: `Order ${(await params).id}` }
}

function paymentSentence({ paidAt, refundedAt }: Order): string {
  if (!paidAt) return 'Not paid yet.'
  if (refundedAt) return `Paid ${formatDay(paidAt)}, refunded ${formatDay(refundedAt)}.`
  return `Paid ${formatDay(paidAt)}.`
}

const LOCAL_HOSTNAMES = ['localhost', '127.0.0.1', '[::1]']
const LOCAL_PROTOCOL = 'http'
const PUBLIC_PROTOCOL = 'https'
const KNOWN_PROTOCOLS = [LOCAL_PROTOCOL, PUBLIC_PROTOCOL]
const DEFAULT_HOST = 'localhost'
const PORT_SUFFIX = /:\d+$/

/** Builds an absolute URL for a path on the host the request came in on. */
async function absoluteUrl(path: string): Promise<string> {
  // Staff paste the link into an email, where a bare path opens nothing
  const requestHeaders = await headers()
  const host = requestHeaders.get('host') ?? DEFAULT_HOST
  const isLocal = LOCAL_HOSTNAMES.includes(host.replace(PORT_SUFFIX, ''))
  // A proxy may list several protocols; only the first, and only http or https, is trusted
  const forwarded = requestHeaders.get('x-forwarded-proto')?.split(',')[0].trim().toLowerCase()
  const protocol = forwarded && KNOWN_PROTOCOLS.includes(forwarded)
    ? forwarded
    : isLocal ? LOCAL_PROTOCOL : PUBLIC_PROTOCOL
  return `${protocol}://${host}${path}`
}

function findOrder(id: string): Order {
  try {
    return getOrder(getDatabase(), Number(id))
  } catch (error) {
    if (error instanceof OrderError) notFound()
    throw error
  }
}

export default async function OrderPage({ params }: PageProps<'/orders/[id]'>) {
  const user = await requireUser()
  const order = findOrder((await params).id)
  const customerLink = await absoluteUrl(`/track/${order.id}/${getLookupCode(getDatabase(), order.id)}`)

  return (
    <Desk user={user}>
      <p><Link href="/orders">All orders</Link></p>
      <h1>Order #{order.id} <StatusBadge status={order.status} /></h1>
      <p>
        {order.customer}, {order.town}. Placed {formatDay(order.placedAt)}.{' '}
        {paymentSentence(order)}
      </p>
      <p className="customer-link">
        Customer link: <a href={customerLink}>{customerLink}</a>{' '}
        <span className="quiet">Send it to the customer so they can see how their order is doing.</span>
      </p>
      <OrderActions
        orderId={order.id}
        status={order.status}
        isPaid={order.paidAt !== null}
        isRefunded={order.refundedAt !== null}
        totalCents={order.totalCents}
        role={user.role}
      />

      <h2>Items</h2>
      <div className="table-box">
        <table>
          <thead>
            <tr>
              <th>Product</th>
              <th className="number">Quantity</th>
              <th className="number">Each</th>
              <th className="number">Total</th>
            </tr>
          </thead>
          <tbody>
            {order.lines.map((line) => (
              <tr key={line.id}>
                <td>{line.product}</td>
                <td className="number">{line.quantity}</td>
                <td className="number">{formatCents(line.unitPriceCents)}</td>
                <td className="number">{formatCents(line.quantity * line.unitPriceCents)}</td>
              </tr>
            ))}
          </tbody>
          <tfoot>
            <tr><th colSpan={3}>Order total</th><td className="number">{formatCents(order.totalCents)}</td></tr>
          </tfoot>
        </table>
      </div>

      <h2>History</h2>
      {order.events.length === 0 && <p className="quiet">Nothing has happened to this order yet.</p>}
      {order.events.length > 0 && (
        <ol className="history">
          {order.events.map((event) => (
            <li key={event.id}>
              {event.what} by {event.userName} <span className="quiet">{formatDayAndTime(event.happenedAt)}</span>
            </li>
          ))}
        </ol>
      )}
    </Desk>
  )
}
