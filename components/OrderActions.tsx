'use client'

import { useRouter } from 'next/navigation'
import { useState } from 'react'
import type { Role } from '@/lib/auth'
import type { Status } from '@/lib/orders'
import { callApi } from './callApi'

type Props = { orderId: number; status: Status; isPaid: boolean; role: Role }

/** The buttons that move an order on. The API checks every rule again. */
export function OrderActions({ orderId, status, isPaid, role }: Props) {
  const router = useRouter()
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const isOpen = status === 'new' || status === 'packed'

  async function run(method: string, path: string, body?: object) {
    setBusy(true)
    setError(await callApi(method, path, body))
    setBusy(false)
    router.refresh()
  }

  function moveTo(next: Status) {
    return run('PATCH', `/api/orders/${orderId}`, { status: next })
  }

  function cancel() {
    if (window.confirm(`Cancel order ${orderId}?`)) return moveTo('cancelled')
  }

  return (
    <div className="actions">
      {status === 'new' && <button type="button" disabled={busy} onClick={() => moveTo('packed')}>Mark packed</button>}
      {status === 'packed' && <button type="button" disabled={busy} onClick={() => moveTo('sent')}>Mark sent</button>}
      {!isPaid && status !== 'cancelled' && (
        <button type="button" disabled={busy} onClick={() => run('POST', `/api/orders/${orderId}/payment`)}>Record payment</button>
      )}
      {isOpen && role === 'owner' && <button type="button" className="danger" disabled={busy} onClick={cancel}>Cancel</button>}
      {error && <p className="error" role="alert">{error}</p>}
    </div>
  )
}
