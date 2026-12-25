import { cookies } from 'next/headers'
import { redirect } from 'next/navigation'
import { findSession, SESSION_COOKIE, type User } from './auth.ts'
import { getDatabase } from './db.ts'

/** For pages: the signed-in user. Anyone else is sent to the sign-in page. */
export async function requireUser(): Promise<User> {
  const token = (await cookies()).get(SESSION_COOKIE)?.value
  const user = findSession(getDatabase(), token)
  if (!user) redirect('/sign-in')
  return user
}
