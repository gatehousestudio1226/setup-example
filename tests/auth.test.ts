import { beforeEach, expect, test } from 'vitest'
import { checkCode, endSession, findSession, startSession, type User } from '@/lib/auth'
import { getDatabase } from '@/lib/db'
import { freshDesk } from './desk'

const db = getDatabase()
const EIGHT_DAYS = 8 * 24 * 60 * 60 * 1000
let staff: User

beforeEach(() => {
  ({ staff } = freshDesk())
})

test('the right code signs in, a wrong code or name does not', () => {
  expect(checkCode(db, 'Bram', 'Bram-code')).toEqual(staff)
  expect(checkCode(db, 'Bram', 'Ida-code')).toBeNull()
  expect(checkCode(db, 'Nobody', 'Bram-code')).toBeNull()
})

test('a session ends when signed out, and after a week', () => {
  const token = startSession(db, staff)
  expect(findSession(db, token)).toEqual(staff)
  expect(findSession(db, token, new Date(Date.now() + EIGHT_DAYS))).toBeNull()
  endSession(db, token)
  expect(findSession(db, token)).toBeNull()
})

test('the cookie token itself is not stored', () => {
  const token = startSession(db, staff)
  expect(JSON.stringify(db.prepare('SELECT * FROM sessions').all())).not.toContain(token)
})
