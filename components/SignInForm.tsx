'use client'

import { useRouter } from 'next/navigation'
import { useState, type FormEvent } from 'react'
import { callApi } from './callApi'

export function SignInForm() {
  const router = useRouter()
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<string | null>(null)

  async function signIn(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    const form = new FormData(event.currentTarget)
    setBusy(true)
    const problem = await callApi('POST', '/api/session', { name: form.get('name'), code: form.get('code') })
    setError(problem)
    setBusy(false)
    if (!problem) router.push('/orders')
  }

  return (
    <form onSubmit={signIn}>
      <label htmlFor="name">Name</label>
      <input id="name" name="name" autoComplete="username" required />
      <label htmlFor="code">Code</label>
      <input id="code" name="code" type="password" autoComplete="current-password" required />
      {error && <p className="error" role="alert">{error}</p>}
      <button type="submit" disabled={busy}>{busy ? 'Signing in' : 'Sign in'}</button>
    </form>
  )
}
