import { NextResponse, type NextRequest } from 'next/server'
import { checkCode, endSession, SESSION_COOKIE, SESSION_SECONDS, startSession } from '@/lib/auth'
import { getDatabase } from '@/lib/db'
import { errorResponse, readBody } from '@/lib/http'

/** Sign in: { "name": "...", "code": "..." } */
export async function POST(request: NextRequest) {
  const { name, code } = await readBody(request)
  const user = typeof name === 'string' && typeof code === 'string'
    ? checkCode(getDatabase(), name.trim(), code.trim())
    : null
  if (!user) return errorResponse(401, 'WRONG_CODE', "That name and code don't match.")

  const response = NextResponse.json({ user })
  response.cookies.set(SESSION_COOKIE, startSession(getDatabase(), user), {
    httpOnly: true,
    sameSite: 'lax',
    secure: process.env.NODE_ENV === 'production',
    path: '/',
    maxAge: SESSION_SECONDS,
  })
  return response
}

/** Sign out. */
export function DELETE(request: NextRequest) {
  const token = request.cookies.get(SESSION_COOKIE)?.value
  if (token) endSession(getDatabase(), token)
  const response = new NextResponse(null, { status: 204 })
  response.cookies.delete(SESSION_COOKIE)
  return response
}
