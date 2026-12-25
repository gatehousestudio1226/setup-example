import { mkdtempSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { DatabaseSync } from 'node:sqlite'
import { afterEach, beforeEach, expect, test } from 'vitest'
import { openDatabase } from '@/lib/db'

const HEX_CODE = /^[0-9a-f]{24}$/
const ORDERS_BEFORE_LOOKUP_CODES = [1041, 1042, 1043, 1044, 1045]

// The orders table as migrations 1 and 2 left it, before lookup codes existed. Written out
// here, not taken from lib/db.ts, so the test describes a database that is already out there.
const SCHEMA_AT_VERSION_2 = `
  CREATE TABLE orders (
    id INTEGER PRIMARY KEY,
    customer TEXT NOT NULL,
    town TEXT NOT NULL,
    status TEXT NOT NULL DEFAULT 'new',
    placed_at TEXT NOT NULL,
    paid_at TEXT
  );
  ALTER TABLE orders ADD COLUMN refunded_at TEXT;
  PRAGMA user_version = 2;
`

let folder: string

beforeEach(() => {
  folder = mkdtempSync(join(tmpdir(), 'order-desk-migration-'))
})

afterEach(() => {
  rmSync(folder, { recursive: true, force: true })
})

test('the lookup-code migration gives every order already in the file its own code', () => {
  const path = join(folder, 'desk.db')
  const old = new DatabaseSync(path)
  old.exec(SCHEMA_AT_VERSION_2)
  const insert = old.prepare("INSERT INTO orders (id, customer, town, placed_at) VALUES (?, 'Old Customer', 'Eastmere', '2026-11-01T10:00:00Z')")
  for (const id of ORDERS_BEFORE_LOOKUP_CODES) insert.run(id)
  old.close()

  const db = openDatabase(path)
  const rows = db.prepare('SELECT id, lookup_code AS lookupCode FROM orders ORDER BY id').all() as
    { id: number; lookupCode: string | null }[]
  const version = (db.prepare('PRAGMA user_version').get() as { user_version: number }).user_version
  db.close()

  expect(version).toBeGreaterThanOrEqual(3)
  expect(rows.map((row) => row.id)).toEqual(ORDERS_BEFORE_LOOKUP_CODES)
  for (const row of rows) expect(row.lookupCode).toMatch(HEX_CODE)
  expect(new Set(rows.map((row) => row.lookupCode)).size).toBe(ORDERS_BEFORE_LOOKUP_CODES.length)
})

test('after the migration, two orders cannot share a lookup code', () => {
  const db = openDatabase(join(folder, 'desk.db'))
  db.exec("INSERT INTO orders (id, customer, town, placed_at) VALUES (1, 'A', 'Eastmere', '2026-12-01T10:00:00Z')")
  const { lookupCode } = db.prepare('SELECT lookup_code AS lookupCode FROM orders WHERE id = 1').get() as { lookupCode: string }
  const duplicate = db.prepare("INSERT INTO orders (id, customer, town, placed_at, lookup_code) VALUES (2, 'B', 'Eastmere', '2026-12-01T10:00:00Z', ?)")
  expect(() => duplicate.run(lookupCode)).toThrow(/UNIQUE/)
  db.close()
})
