# Plan: refund button

## Context

The director wants a refund button on the orders page. The desk doesn't move money: "Record
payment" only notes that the customer paid. A refund works the same way. It notes that the
**whole order total** went back to the customer (director's choice A). The money itself goes
back through the card terminal or the bank.

`CLAUDE.md`, off limits: only the owner may give money back, and a test has to prove that
staff can't.

## Decisions (Nova's recommendations, accepted by the director as defaults)

| Question | Decision |
|---|---|
| How much | The whole order total, once (director: A) |
| Who | Owner only. Checked in `lib/orders.ts` inside the transaction; the button is hidden for staff too, but hiding it is not the check |
| Which orders | Paid and not yet refunded, **in any status**. Cancelled-after-payment is the usual case; a sent order can need one too (a pot arrives broken) |
| Does it change the status | No. Refunding and cancelling stay separate actions. The owner cancels first if the order should stop |
| Which pages | Both. `OrderActions` is shared, so the button shows on the orders list and on the order page |
| Confirmation | `window.confirm('Refund order N ($60.00)?')`, the same pattern as Cancel; red `danger` button |
| Shown afterwards | The Payment column reads "Refunded <day>" instead of "Paid <day>"; the order page says "Paid <day>, refunded <day>." History line: "Refund recorded" |
| After a refund | No "Record payment" again (`paid_at` stays set). A second refund answers 409 |

## Applicable gates

Full feature (API + UI + schema).

Applicable gates: Lens, Shield, Test

## Files

**Byte (`backend-dev`)**, first, because the contract comes from here:
- `lib/db.ts`: a **new** second `MIGRATIONS` entry `ALTER TABLE orders ADD COLUMN refunded_at TEXT;`. The first entry stays as it is.
- `lib/orders.ts`: `refunded_at AS refundedAt` in `SUMMARY_SQL`; `refundedAt: string | null` on `OrderSummary`; new `recordRefund(db, id, user)`:
  owner check (`NOT_ALLOWED`, "Only the owner can give money back."), then not paid → `WRONG_STATE`,
  already refunded → `WRONG_STATE`, then `UPDATE … SET refunded_at`, then `addEvent(…, 'Refund recorded')`, all in one `transaction`.
  The owner check comes first so that staff never learn anything from the state errors.
- `app/api/orders/[id]/refund/route.ts`: `POST`, no body, a few lines inside `orderRoute`, like `payment/route.ts`.

**Pixel (`ui-designer`)**, after Byte:
- `components/OrderActions.tsx`: take `isRefunded` and `totalCents` props; a "Refund" button when `role === 'owner' && isPaid && !isRefunded`, confirm with `formatCents`, `POST /api/orders/<id>/refund`.
- `components/OrdersTable.tsx`, `app/orders/[id]/page.tsx`: pass the new plain props and show "Refunded <day>" with `formatDay`.
- `app/globals.css` only if needed (reuse `.danger`).

**Test (`tester`)**:
- `tests/orders.test.ts`: owner refunds a paid order (any status, cancelled included) and the history line is added; refunding an unpaid order → `WRONG_STATE`; a second refund → `WRONG_STATE`; **staff → `NOT_ALLOWED`, and nothing in the order or its history changes**.
- `tests/api.test.ts`: owner gets 200 with `refundedAt` set; **staff get 403** `NOT_ALLOWED`; signed out 401; unknown order 404; second time 409.
- `tests/desk.ts`: `addOrder` accepts `refundedAt` if needed.

**Docs** (Nova asks Byte to edit, same pull request): `README.md`, with a new row in the role table
`| Record a refund (the whole order) | no | yes |` and one line under "What it does" saying that a
refund is only noted, like a payment.

No new package. No change to `package.json`, `next.config.ts` or `tsconfig.json`. `data/` untouched.
`scripts/seed.ts` unchanged (seeded orders simply start unrefunded).

## Pipeline

Byte → Pixel → Lens + Shield-quick (parallel) → Test → Flow (`feat/refund-button-20261225`, PR into `main`).
Retries per `retry_policy.md`, starting at `retry: 0`.

## Verification

1. `npm test`, `npm run typecheck`, `npm run build` all pass.
2. Nova looks at it as a user: seed `/tmp/order-desk-try.db`, dev server on port 3100 (restarted
   after the migration), Playwright from a temp folder outside the repo:
   - Nadia (owner): Refund is shown only on paid, unrefunded orders; the confirm appears; afterwards the
     row reads "Refunded …", the button is gone, and the order page history shows "Refund recorded by Nadia".
   - Theo (staff): no Refund button anywhere, and a hand-made `POST /api/orders/<id>/refund` gets 403.
3. Stop the dev server by its port.
