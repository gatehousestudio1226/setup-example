import { mkdirSync } from 'node:fs'
import { dirname } from 'node:path'
import { DatabaseSync } from 'node:sqlite'

export const DEFAULT_DATABASE = './data/order-desk.db'
const IN_MEMORY = ':memory:'

/**
 * Each entry runs once per database, in order. Never edit one that has shipped:
 * add a new entry instead. SQLite's user_version counts how many have run.
 */
const MIGRATIONS = [
  `
  CREATE TABLE users (
    id INTEGER PRIMARY KEY,
    name TEXT NOT NULL UNIQUE,
    role TEXT NOT NULL CHECK (role IN ('staff', 'owner')),
    code_salt TEXT NOT NULL,
    code_hash TEXT NOT NULL
  );
  CREATE TABLE sessions (
    token_hash TEXT PRIMARY KEY,
    user_id INTEGER NOT NULL REFERENCES users (id),
    expires_at TEXT NOT NULL
  );
  CREATE TABLE orders (
    id INTEGER PRIMARY KEY,
    customer TEXT NOT NULL,
    town TEXT NOT NULL,
    status TEXT NOT NULL DEFAULT 'new',
    placed_at TEXT NOT NULL,
    paid_at TEXT
  );
  CREATE TABLE order_lines (
    id INTEGER PRIMARY KEY,
    order_id INTEGER NOT NULL REFERENCES orders (id),
    product TEXT NOT NULL,
    quantity INTEGER NOT NULL CHECK (quantity > 0),
    unit_price_cents INTEGER NOT NULL CHECK (unit_price_cents >= 0)
  );
  CREATE TABLE order_events (
    id INTEGER PRIMARY KEY,
    order_id INTEGER NOT NULL REFERENCES orders (id),
    user_name TEXT NOT NULL,
    what TEXT NOT NULL,
    happened_at TEXT NOT NULL
  );
  CREATE INDEX order_lines_by_order ON order_lines (order_id);
  CREATE INDEX order_events_by_order ON order_events (order_id);
  `,
  `
  ALTER TABLE orders ADD COLUMN refunded_at TEXT;
  `,
  // The customer's private lookup code: 96 random bits as 24 hex characters. A trigger sets
  // it because the website inserts orders straight into SQLite and never goes through the
  // desk's code, so this is the one place every new order passes. LOOKUP_CODE_LENGTH in
  // lib/orders.ts is 2 hex characters × these 12 bytes; a new length needs a new migration
  // and that constant changed with it.
  `
  ALTER TABLE orders ADD COLUMN lookup_code TEXT;
  UPDATE orders SET lookup_code = lower(hex(randomblob(12))) WHERE lookup_code IS NULL;
  CREATE UNIQUE INDEX orders_by_lookup_code ON orders (lookup_code);
  CREATE TRIGGER orders_get_lookup_code AFTER INSERT ON orders
  WHEN NEW.lookup_code IS NULL
  BEGIN
    UPDATE orders SET lookup_code = lower(hex(randomblob(12))) WHERE id = NEW.id;
  END;
  `,
]

/** Opens a database file and brings its tables up to date. */
export function openDatabase(path: string): DatabaseSync {
  if (path !== IN_MEMORY) mkdirSync(dirname(path), { recursive: true })
  const db = new DatabaseSync(path)
  db.exec('PRAGMA journal_mode = WAL; PRAGMA foreign_keys = ON; PRAGMA busy_timeout = 5000;')
  migrate(db)
  return db
}

function migrate(db: DatabaseSync) {
  const { user_version: done } = db.prepare('PRAGMA user_version').get() as { user_version: number }
  for (const [index, sql] of MIGRATIONS.entries()) {
    if (index < done) continue
    transaction(db, () => {
      db.exec(sql)
      db.exec(`PRAGMA user_version = ${index + 1}`)
    })
  }
}

/** Runs `work` in one transaction: all of its writes are kept, or none. */
export function transaction<Result>(db: DatabaseSync, work: () => Result): Result {
  db.exec('BEGIN IMMEDIATE')
  try {
    const result = work()
    db.exec('COMMIT')
    return result
  } catch (error) {
    db.exec('ROLLBACK')
    throw error
  }
}

const shared = globalThis as typeof globalThis & { orderDeskDatabase?: DatabaseSync }

/** The app's own connection. It is kept on globalThis so a hot reload doesn't open another. */
export function getDatabase(): DatabaseSync {
  shared.orderDeskDatabase ??= openDatabase(process.env.ORDER_DESK_DB || DEFAULT_DATABASE)
  return shared.orderDeskDatabase
}
