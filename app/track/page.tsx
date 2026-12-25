import type { Metadata } from 'next'
import { LookupForm } from '@/components/LookupForm'

export const metadata: Metadata = { title: 'Look up an order' }

/** Public: a customer checks an order with its number and lookup code. No session, no desk frame. */
export default function TrackPage() {
  return (
    <main className="track">
      <h1>Look up your order</h1>
      <p className="quiet">Type your order number and the lookup code we sent you.</p>
      <LookupForm />
    </main>
  )
}
