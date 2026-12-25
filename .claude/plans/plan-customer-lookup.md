# Plan: customers look up their order without signing in

## Context

Customers should be able to see how their order is doing without a desk account. Today every
page and route needs a sign-in (`requireUser`, `orderRoute`). An order row holds `customer`,
`town`, status, dates and items. It has no email and no secret, and order numbers count up
from 1041. So a lookup by number alone would let anyone read every order by trying
1041, 1042, …

**Director's choice A:** the customer proves it is their order with a private lookup code.
The link looks like `/track/1047/3f9c0a…`. The director left the other questions to Nova's
recommendations, written below.

## Decisions (Nova's recommendations)

| Question | Decision |
|---|---|
| Where the code comes from | The desk makes it. The website writes orders straight into SQLite and is outside this repo, so a SQLite **trigger** gives every new order a code when the website leaves it empty. The same migration fills in a code for every order already in the file. The website does not have to change for codes to exist |
| What the code is | 24 hex characters from `lower(hex(randomblob(12)))`, which is 96 random bits and can't be guessed. One per order, `UNIQUE` |
| Stored how | As plain text, so the desk can show the link again whenever a customer asks. It only opens a read-only view of one order, so it is not a password. It is compared with `timingSafeEqual` |
| How the customer gets it | On the desk's order page, staff and owner both see a **Customer link** to copy and send. Getting the website's confirmation email to include the link is a follow-up for the website, outside this PR |
| URL shape | `/track/[id]/[code]`: a public page that is a server component. No API route, because nothing changes |
| What the customer sees | Order number; a status in plain words (new → "Received", packed → "Packed, ready to go out", sent → "Sent", cancelled → "Cancelled"); the day it was placed; the items and total; "Paid", "Not paid yet" or "Refunded" |
| What the customer does not see | Staff names, the history, the customer's name and town, and any buttons. A forwarded link then shows nothing personal. The lookup gets its own small type (`CustomerOrder`), built in `lib/orders.ts`, so the desk's `Order` with `events` can never reach that page by mistake |
| Wrong code, unknown order, bad number | All three get the same "not found" page with the same wording, so a stranger can't tell whether order 1047 exists |
| Search engines and referrers | The page sets `robots: noindex` and `referrer: no-referrer`, so the code doesn't leak through a link the customer clicks |
| Rate limit | None. With 96 bits, guessing is hopeless, and a limit would mean new state to keep |
| Does the desk's API return the code? | No. `lookupCode` stays out of `SUMMARY_SQL` and `Order`. A separate `getLookupCode(db, id)` is called only by the desk's order page |
| Off-limits rule (cancel/refund) | Unaffected: the customer page can't change anything. A test proves it has no way to write |

**For the director to know:** customers can only open the link if the desk is reachable from
the internet. This plan doesn't change where the desk is hosted. If it runs only on the
pottery's own network, the page works for staff but not for customers until it is published.

## Applicable gates

Full feature (schema + UI; a new public entry point, so Shield matters most here).

Applicable gates: Lens, Shield, Test

## Files

**Byte (`backend-dev`)**, first:
- `lib/db.ts`: a **new** third `MIGRATIONS` entry. The first two stay as they are:
  `ALTER TABLE orders ADD COLUMN lookup_code TEXT;`,
  `UPDATE orders SET lookup_code = lower(hex(randomblob(12))) WHERE lookup_code IS NULL;`,
  `CREATE UNIQUE INDEX orders_by_lookup_code ON orders (lookup_code);`, and an
  `AFTER INSERT ON orders WHEN NEW.lookup_code IS NULL` trigger that sets it the same way.
  A comment on the entry explains why it is a trigger: the website inserts rows directly.
- `lib/orders.ts`: a `CustomerOrder` type (id, status, placedAt, paidAt, refundedAt, lines, totalCents);
  `findCustomerOrder(db, id, code): CustomerOrder`, which throws `OrderError('NOT_FOUND', …)` with
  one message for a missing order and a wrong code (constant-time compare of equal-length buffers; a
  wrong length is just "not found"); `getLookupCode(db, id): string`.
- `scripts/seed.ts`: after the two sign-in codes, also print one customer link for trying
  (the trigger fills the codes, so the inserts don't change).

**Pixel (`ui-designer`)**, after Byte (read `node_modules/next/dist/docs/` on dynamic params and metadata first):
- `app/track/[id]/[code]/page.tsx`: public, no `requireUser`, no `Desk` wrapper (no sign-out bar).
  Calls `findCustomerOrder`, `notFound()` on `OrderError`. A `generateMetadata` with noindex,
  no-referrer and the title "Your order #N".
- `app/track/[id]/[code]/not-found.tsx` (or a shared one): "We couldn't find that order. Check the
  link in your email, or get in touch with us."
- `app/orders/[id]/page.tsx`: a "Customer link" line with the `/track/…` link, for both roles.
- `app/globals.css`: a few lines for the customer page if needed, using the existing colours.

**Test (`tester`)**:
- `tests/orders.test.ts`: a raw `INSERT` without a code (as the website does it) gets a 24-hex
  code; two orders get different codes; `findCustomerOrder` with the right code returns the order,
  without `customer`, `town` or `events`; a wrong code, a code of another length, another order's code
  and an unknown order number all throw `NOT_FOUND` **with the same message**; a lookup changes
  nothing in the order or its history.
- `tests/orders.test.ts` or a new `tests/db.test.ts`: the migration fills codes for orders that
  existed before it (a database opened at `user_version` 2 with rows, then migrated).
- `tests/api.test.ts`: the desk's `{ order }` responses don't contain `lookupCode`.
- `tests/desk.ts`: `addOrder` unchanged (the trigger fills the code); add a `lookupCodeOf(id)` helper.

**Docs** (Nova asks Byte to edit, same PR): `README.md`. Under "What it does": the customer link
and what it shows. In the role table: `| Copy an order's customer link | yes | yes |`. Plus one line
that customers need the desk to be reachable to use it.

No new package. No change to `package.json`, `next.config.ts`, `tsconfig.json` or `.github/`.
`data/` untouched. `CLAUDE.md` unchanged.

## Pipeline

Byte → Pixel → Lens + Shield-quick (parallel) → Test → Flow (`feat/customer-lookup-20261225`, PR into `main`).
Retries per `retry_policy.md`, starting at `retry: 0`.

## Verification

1. `npm test`, `npm run typecheck`, `npm run build` all pass.
2. Nova looks at it as a user: seed `/tmp/order-desk-try.db`, dev server on port 3100, Playwright
   from a temp folder outside the repo:
   - Signed out, the printed customer link shows status, items, total and payment, with no names,
     history or buttons, and no redirect to sign-in.
   - The same order with one character of the code changed, another order's number with this code,
     and `/track/99999/<code>` all show the same not-found page.
   - The page's HTML has `noindex` and `no-referrer`.
   - Signed in as Theo (staff) and as Nadia (owner), the order page shows the customer link, and it opens.
   - `/orders` and `/api/orders/<id>/…` still need a sign-in.
3. Stop the dev server by its port.
