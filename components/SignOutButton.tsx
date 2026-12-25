'use client'

import { useRouter } from 'next/navigation'
import { callApi } from './callApi'

export function SignOutButton() {
  const router = useRouter()

  async function signOut() {
    await callApi('DELETE', '/api/session')
    router.push('/sign-in')
    router.refresh()
  }

  return <button type="button" className="plain" onClick={signOut}>Sign out</button>
}
