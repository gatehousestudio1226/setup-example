import type { Metadata } from 'next'
import Link from 'next/link'
import { Desk } from '@/components/Desk'
import { OrdersTable } from '@/components/OrdersTable'
import { getDatabase } from '@/lib/db'
import { isStatus, listOrders, STATUSES } from '@/lib/orders'
import { requireUser } from '@/lib/session'

export const metadata: Metadata = { title: 'Orders' }

export default async function OrdersPage({ searchParams }: PageProps<'/orders'>) {
  const user = await requireUser()
  const { status } = await searchParams
  const chosen = isStatus(status) ? status : undefined
  const orders = listOrders(getDatabase(), chosen)

  return (
    <Desk user={user}>
      <h1>Orders</h1>
      <nav className="filters" aria-label="Show orders by status">
        <Link href="/orders" aria-current={chosen ? undefined : 'page'}>All</Link>
        {STATUSES.map((name) => (
          <Link key={name} href={`/orders?status=${name}`} aria-current={chosen === name ? 'page' : undefined}>
            {name}
          </Link>
        ))}
      </nav>
      {orders.length > 0
        ? <OrdersTable orders={orders} role={user.role} />
        : <p className="empty">No {chosen} orders right now.</p>}
    </Desk>
  )
}
