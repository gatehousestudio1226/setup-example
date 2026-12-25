import type { Metadata } from 'next'
import { SignInForm } from '@/components/SignInForm'

export const metadata: Metadata = { title: 'Sign in' }

export default function SignInPage() {
  return (
    <main className="sign-in">
      <h1>Order desk</h1>
      <p>Sign in with your name and your code.</p>
      <SignInForm />
    </main>
  )
}
