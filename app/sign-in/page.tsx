import type { Metadata } from 'next'
import Link from 'next/link'
import { SignInForm } from '@/components/SignInForm'

export const metadata: Metadata = { title: 'Sign in' }

export default function SignInPage() {
  return (
    <main className="sign-in">
      <h1>Order desk</h1>
      <p>Sign in with your name and your code.</p>
      <SignInForm />
      <p className="sign-in-aside"><Link href="/track">Look up an order</Link></p>
    </main>
  )
}
