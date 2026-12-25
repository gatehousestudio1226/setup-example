import Link from 'next/link'
import type { Role } from '@/lib/auth'
import { formatCents, formatDay } from '@/lib/format'
import type { OrderSummary } from '@/lib/orders'
import { OrderActions } from './OrderActions'
import { StatusBadge } from './StatusBadge'

function paymentText(order: OrderSummary) {
  if (order.refundedAt) return `Refunded ${formatDay(order.refundedAt)}`
  if (order.paidAt) return `Paid ${formatDay(order.paidAt)}`
  return <span className="quiet">Not paid</span>
}

/** Every order in one table, with its buttons on each row. */
export function OrdersTable({ orders, role }: { orders: OrderSummary[]; role: Role }) {
  return (
    <div className="table-box">
      <table>
        <thead>
          <tr>
            <th>Order</th>
            <th>Customer</th>
            <th>Placed</th>
            <th className="number">Items</th>
            <th className="number">Total</th>
            <th>Payment</th>
            <th>Status</th>
            <th>Next step</th>
          </tr>
        </thead>
        <tbody>
          {orders.map((order) => (
            <tr key={order.id}>
              <td><Link href={`/orders/${order.id}`}>#{order.id}</Link></td>
              <td>{order.customer} <span className="quiet">{order.town}</span></td>
              <td>{formatDay(order.placedAt)}</td>
              <td className="number">{order.itemCount}</td>
              <td className="number">{formatCents(order.totalCents)}</td>
              <td>{paymentText(order)}</td>
              <td><StatusBadge status={order.status} /></td>
              <td>
                <OrderActions
                  orderId={order.id}
                  status={order.status}
                  isPaid={order.paidAt !== null}
                  isRefunded={order.refundedAt !== null}
                  totalCents={order.totalCents}
                  role={role}
                />
              </td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  )
}
