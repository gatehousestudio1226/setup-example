'use client'

import { useState, type FormEvent } from 'react'
import { formatCents, formatDay } from '@/lib/format'
import type { PaidState, PublicOrder, PublicOrderLine } from '@/lib/lookup'
import type { Status } from '@/lib/orders'
import { callApiFor } from './callApi'

// The desk's own words ("new") mean little to a customer, so the page says what happened.
const STATUS_WORDS: Record<Status, string> = {
  new: 'Received',
  packed: 'Packed',
  sent: 'Sent',
  cancelled: 'Cancelled',
}

const PAID_WORDS: Record<PaidState, string> = {
  paid: 'Paid',
  unpaid: 'Not paid yet',
  refunded: 'Refunded',
}

type LookupAnswer = { order: PublicOrder }

/** "#7" and " 7 " both mean order 7. Anything else is sent as null, and the API explains. */
function orderNumber(typed: string): number | null {
  const digits = typed.trim().replace(/^#/, '')
  return digits === '' ? null : Number(digits)
}

/** The public form on /track: an order number and a lookup code, then what the customer may see. */
export function LookupForm() {
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const [order, setOrder] = useState<PublicOrder | null>(null)

  async function lookUp(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    const form = new FormData(event.currentTarget)
    setBusy(true)
    setOrder(null)
    const result = await callApiFor<LookupAnswer>('POST', '/api/lookup', {
      orderId: orderNumber(String(form.get('orderId') ?? '')),
      code: String(form.get('code') ?? ''),
    })
    setError(result.error)
    setOrder(result.answer?.order ?? null)
    setBusy(false)
  }

  return (
    <>
      <form className="lookup-form" onSubmit={lookUp}>
        <label htmlFor="orderId">Order number</label>
        <input id="orderId" name="orderId" inputMode="numeric" autoComplete="off" required />
        <label htmlFor="code">Lookup code</label>
        <input
          id="code" name="code" autoComplete="off" autoCapitalize="characters" spellCheck={false}
          placeholder="K7QM-4PZD-X2RT" required
        />
        {error && <p className="error" role="alert">{error}</p>}
        <button type="submit" disabled={busy}>{busy ? 'Looking up' : 'Look up'}</button>
      </form>
      <div aria-live="polite">{order && <PublicOrderView order={order} />}</div>
    </>
  )
}

function PublicOrderView({ order }: { order: PublicOrder }) {
  return (
    <section className="public-order" aria-label={`Order ${order.id}`}>
      <h2>Order #{order.id} <span className={`badge ${order.status}`}>{STATUS_WORDS[order.status]}</span></h2>
      <dl className="public-facts">
        <dt>Placed</dt><dd>{formatDay(order.placedAt)}</dd>
        <dt>Payment</dt><dd>{PAID_WORDS[order.paid]}</dd>
      </dl>
      {order.lines.length === 0 && <p className="quiet">This order has no items.</p>}
      {order.lines.length > 0 && (
        <ul className="public-lines">
          {/* Public lines carry no id, and their order never changes on this screen. */}
          {order.lines.map((line, index) => <PublicLine key={index} line={line} />)}
        </ul>
      )}
      <p className="public-total"><span>Total</span><span className="number">{formatCents(order.totalCents)}</span></p>
    </section>
  )
}

function PublicLine({ line }: { line: PublicOrderLine }) {
  return (
    <li>
      <span>
        {line.product}
        <span className="quiet"> {line.quantity} × {formatCents(line.unitPriceCents)}</span>
      </span>
      <span className="number">{formatCents(line.quantity * line.unitPriceCents)}</span>
    </li>
  )
}
