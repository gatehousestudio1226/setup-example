import Link from 'next/link'
import type { ReactNode } from 'react'
import type { User } from '@/lib/auth'
import { SignOutButton } from './SignOutButton'

/** The frame around every signed-in page. */
export function Desk({ user, children }: { user: User; children: ReactNode }) {
  return (
    <>
      <header className="top">
        <Link href="/orders" className="brand">Order desk</Link>
        <span>{user.name} <span className="quiet">{user.role}</span></span>
        <SignOutButton />
      </header>
      <main>{children}</main>
    </>
  )
}
