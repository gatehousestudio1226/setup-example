import type { Status } from '@/lib/orders'

export function StatusBadge({ status }: { status: Status }) {
  return <span className={`badge ${status}`}>{status}</span>
}
