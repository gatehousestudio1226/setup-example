import { randomInt } from 'node:crypto'
import { createUser } from '../lib/auth.ts'
import { DEFAULT_DATABASE, openDatabase, transaction } from '../lib/db.ts'
import { getLookupCode } from '../lib/orders.ts'

// customer, town, status, placed, paid, then product / quantity / price in cents
type SeedOrder = [string, string, string, string, string | null, [string, number, number][]]

const FIRST_NUMBER = 1041
const ORDERS: SeedOrder[] = [
  ['Odile Fenn', 'Harrow Bay', 'sent', '2026-12-08T09:14:00Z', '2026-12-08T09:20:00Z', [['Dinner plate', 4, 2600]]],
  ['Marlo Quist', 'Eastmere', 'sent', '2026-12-09T13:40:00Z', '2026-12-10T08:05:00Z', [['Speckled mug', 2, 1800], ['Butter dish', 1, 3400]]],
  ['Priya Nandal', 'Larch Hill', 'cancelled', '2026-12-10T10:02:00Z', '2026-12-10T10:11:00Z', [['Planter, large', 1, 6200]]],
  ['Gil Tremont', 'Eastmere', 'sent', '2026-12-11T15:27:00Z', null, [['Pasta bowl', 6, 2200]]],
  ['Ruth Calloway', 'Stonecroft', 'packed', '2026-12-14T08:48:00Z', '2026-12-14T09:01:00Z', [['Small jug', 1, 2400], ['Speckled mug', 4, 1800]]],
  ['Tomas Rydell', 'Harrow Bay', 'packed', '2026-12-14T16:33:00Z', null, [['Egg cup, pair', 3, 1250]]],
  ['Hana Kovarik', 'Larch Hill', 'cancelled', '2026-12-15T11:09:00Z', null, [['Small jug', 2, 2400]]],
  ['Wren Halloway', 'Stonecroft', 'packed', '2026-12-16T12:55:00Z', '2026-12-16T13:00:00Z', [['Dinner plate', 6, 2600], ['Pasta bowl', 6, 2200]]],
  ['Sam Adeyemo', 'Eastmere', 'new', '2026-12-17T09:30:00Z', '2026-12-17T09:34:00Z', [['Butter dish', 1, 3400]]],
  ['Lena Vossberg', 'Larch Hill', 'new', '2026-12-17T14:12:00Z', null, [['Speckled mug', 6, 1800]]],
  ['Peter Lowrie', 'Harrow Bay', 'new', '2026-12-18T10:21:00Z', '2026-12-18T10:24:00Z', [['Planter, small', 3, 1950]]],
  ['Agnes Birtwell', 'Stonecroft', 'new', '2026-12-18T17:46:00Z', null, [['Egg cup, pair', 2, 1250], ['Small jug', 1, 2400]]],
]

// What Theo or Nadia did to an order to get it to its status, about a day apart.
const HISTORY: Record<string, [string, string][]> = {
  packed: [['Theo', 'Marked packed']],
  sent: [['Theo', 'Marked packed'], ['Theo', 'Marked sent']],
  cancelled: [['Nadia', 'Marked cancelled']],
}
const DAY = 24 * 60 * 60 * 1000

const CODE_ALPHABET = 'abcdefghjkmnpqrstuvwxyz23456789'
const CODE_LENGTH = 12

function newCode(): string {
  return Array.from({ length: CODE_LENGTH }, () => CODE_ALPHABET[randomInt(CODE_ALPHABET.length)]).join('')
}

const path = process.env.ORDER_DESK_DB || DEFAULT_DATABASE
const db = openDatabase(path)
const codes = { Nadia: newCode(), Theo: newCode() }

transaction(db, () => {
  for (const table of ['order_events', 'order_lines', 'orders', 'sessions', 'users']) db.exec(`DELETE FROM ${table}`)
  createUser(db, 'Nadia', 'owner', codes.Nadia)
  createUser(db, 'Theo', 'staff', codes.Theo)
  const addOrder = db.prepare('INSERT INTO orders (id, customer, town, status, placed_at, paid_at) VALUES (?, ?, ?, ?, ?, ?)')
  const addLine = db.prepare('INSERT INTO order_lines (order_id, product, quantity, unit_price_cents) VALUES (?, ?, ?, ?)')
  const addEvent = db.prepare('INSERT INTO order_events (order_id, user_name, what, happened_at) VALUES (?, ?, ?, ?)')
  for (const [index, [customer, town, status, placedAt, paidAt, lines]] of ORDERS.entries()) {
    const id = FIRST_NUMBER + index
    addOrder.run(id, customer, town, status, placedAt, paidAt)
    for (const [product, quantity, unitPriceCents] of lines) addLine.run(id, product, quantity, unitPriceCents)
    if (paidAt) addEvent.run(id, 'Theo', 'Payment recorded', paidAt)
    for (const [step, [person, what]] of (HISTORY[status] ?? []).entries()) {
      addEvent.run(id, person, what, new Date(Date.parse(placedAt) + (step + 1) * DAY).toISOString())
    }
  }
})
// The first seeded order is a sent one; the trigger in lib/db.ts gave it its code.
const customerLinkOrder = FIRST_NUMBER
const customerLink = `/track/${customerLinkOrder}/${getLookupCode(db, customerLinkOrder)}`
db.close()

console.log(`${path} now holds ${ORDERS.length} made-up orders and two people.`)
console.log('Sign-in codes, shown only this once (run the seed again for new ones):')
console.log(`  Nadia, owner   ${codes.Nadia}`)
console.log(`  Theo, staff    ${codes.Theo}`)
console.log('A customer link to try, no sign-in needed (a sent order):')
console.log(`  ${customerLink}`)
