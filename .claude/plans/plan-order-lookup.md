# Plan: customers look up their order without signing in

## Director's calls (read first)

1. **A change to sign-in and a new data store.** This adds the desk's first page and route
   that work without a session, one new column and one new table. Alternative: no public
   page, and staff answer "where is my order?" emails by hand, as now.
2. **How a customer proves the order is theirs: order number + a private lookup code**
   (director: A). The website is a separate app and is **not changed by this plan**, so
   for now staff make the code on the order page and send it to the customer. The website
   can learn to make codes later with the same function (a separate task, outside this repo).
3. **A proposed `CLAUDE.md` change** (the director owns that file): under "How this code does
   things", add *"`/api/lookup` is the only route without a session. It reads, never changes,
   and answers only what `lookUpOrder` returns."*

No new package. No change to `package.json`, `next.config.ts`, `tsconfig.json` or `.github/`.
`data/` untouched.

## Context

- Order numbers count up (1, 2, 3…), so a number alone can't be the key: anyone could
  try every number in turn.
- Orders hold no secret today: customer, town, status, dates, lines.
- The history holds staff names. A customer must never see it.
- Every route checks the session in `orderRoute` (`lib/http.ts`), and every page calls
  `requireUser`. The lookup can't use either, so it gets its own small route.

## Decisions (Nova's recommendations, accepted by the director as defaults)

| Question | Decision |
|---|---|
| The code | 12 characters from a 31-character alphabet without look-alikes (no `0 O 1 I L`), shown as `K7QM-4PZD-X2RT`. About 59 bits, from `crypto.randomBytes`. Typed in any case, with or without dashes or spaces |
| Storing it | Only a SHA-256 hash, in a new `orders.lookup_code_hash` column. The code is random and long like a session token, so a fast hash is enough (sign-in codes are short and chosen by people, so those use scrypt) |
| Who makes one | Staff and owner, on the order page: "Make lookup code". The code is shown **once**, with a copy button and the line "Send this to the customer. It won't be shown again." Making a new one replaces the old one, which stops working at once. History line: "Lookup code made" |
| Which orders | Any status. A cancelled order shows as cancelled |
| What the customer sees | Order number, the day it was placed, status in plain words ("Received", "Packed", "Sent", "Cancelled"), the lines (product, quantity, price), the total, "Paid" / "Not paid yet" / "Refunded". **Not shown:** the history, staff names, customer name, town |
| A wrong answer | An unknown order, an order without a code and a wrong code all get the same answer: 404 `NOT_FOUND`, "We couldn't find an order with that number and code." The hash comparison uses `timingSafeEqual`, so the reply takes the same time either way and never reveals which orders exist |
| Limiting guesses | **Changed after Shield-quick (director: A).** 10 failed lookups **per order number** per 15 minutes, then 429 `TOO_MANY`, "Too many tries. Please wait a few minutes." No header is trusted and there is no shared "unknown" visitor, so one person cannot lock everyone out. Failures are counted for unknown numbers too, so a 429 never reveals that an order exists. One row per order number (count, window start), expired rows removed. Order numbers above a named maximum are refused with 400, which keeps the table small. Accepted trade-off: someone who knows a customer's order number can keep that one lookup locked |
| Request shape | `POST /api/lookup` with `{ "orderId": 7, "code": "K7QM-4PZD-X2RT" }`. POST keeps the code out of URLs, browser history and server logs. A successful lookup is not a change, so it adds no history line |
| Where | A public page `/track`: a heading, two fields and a button, then the order below the form. A small "Look up an order" link under the sign-in form, for customers who end up there |
| The desk itself | Unchanged for everything else. Cancel and refund stay owner-only. Nothing a customer does can change an order |

## Applicable gates

Full feature (API + UI + schema).

Applicable gates: Lens, Shield, Test

Shield-quick gets an explicit brief: a new unauthenticated route, the hash comparison,
the rate limit, and what the public answer leaks. Because it is the first public route,
Nova also recommends **Shield in full mode before this is released.**

## Files

**Byte (`backend-dev`)**, first, because the contract comes from here. Byte reads
`node_modules/next/dist/docs/` for route handlers first (`AGENTS.md`).
- `lib/db.ts`: a **new** third `MIGRATIONS` entry:
  `ALTER TABLE orders ADD COLUMN lookup_code_hash TEXT;`,
  `CREATE TABLE lookup_failures (id INTEGER PRIMARY KEY, client TEXT NOT NULL, failed_at TEXT NOT NULL);`
  and an index on `(client, failed_at)`. Entries 1 and 2 stay as they are.
- `lib/lookup.ts` (new; imports with `.ts` endings):
  - `makeLookupCode(db, orderId, user): string`: in one `transaction`, checks the order
    exists, stores the hash, runs `addEvent(…, 'Lookup code made')` and returns the plain code.
    `addEvent` is exported from `orders.ts` for this.
  - `lookUpOrder(db, orderId, code, client, now?)`: the rate-limit check, the normalised
    code, the constant-time compare, records a failure, and returns a `PublicOrder`
    (`{ id, placedAt, status, paid: 'paid' | 'unpaid' | 'refunded', lines, totalCents }`),
    built field by field and never by spreading a row, so no new column leaks by accident.
  - Constants for the alphabet, length, limit and window, each with a comment on why.
- `lib/orders.ts`: `OrderErrorCode` gains `TOO_MANY`. `addEvent` is exported.
- `lib/http.ts`: `TOO_MANY: 429` in `HTTP_STATUS`, and the `OrderError`-to-JSON step pulled
  out as `orderErrorResponse` so the lookup route can use it without `orderRoute`.
- `app/api/orders/[id]/lookup-code/route.ts`: `POST` inside `orderRoute`. It answers
  `{ "order": …, "code": "…" }`, so the wrapper's type allows the extra field (a small,
  typed change to `OrderAction`, or its own few lines, whichever Byte finds cleaner. Lens judges).
- `app/api/lookup/route.ts`: `POST`, reads the body with `readBody`, answers `{ "order": PublicOrder }`.
- `README.md` (Nova asks Byte): a new row in the role table, `| Make a lookup code for a customer | yes | yes |`,
  and a short "Customers" paragraph: what `/track` shows, that codes come from the desk for now,
  and that a new code replaces the old one.

**Pixel (`ui-designer`)**, after Byte:
- `app/track/page.tsx` (new, public, no `requireUser`) and `components/LookupForm.tsx` (client).
  It receives and renders only plain values, using `formatCents` and `formatDay`.
- `components/LookupCodeButton.tsx` (client), on `app/orders/[id]/page.tsx`: the confirm
  "Make a new lookup code? The old one stops working." only when one exists (the page gets a
  plain `hasLookupCode` boolean), then shows the code once with a copy button.
- `app/sign-in/page.tsx`: the "Look up an order" link.
- `app/globals.css`: styles with the existing colours. The page works from 320 px wide up.

**Test (`tester`)**:
- `tests/lookup.test.ts`: right code → the public order, with **no** `events`, `customer`,
  `town` or user names anywhere in the result; code typed lower case or without dashes works;
  wrong code, unknown order and order without a code all give the same `NOT_FOUND` and message;
  a new code stops the old one; the 11th failure in the window → `TOO_MANY`, even with the right code;
  after the window it works again; making a code adds "Lookup code made"; only a hash is stored
  (the plain code isn't in the row).
- `tests/api.test.ts`: `POST /api/lookup` works signed out (200 / 404 / 429 / 400 for a missing
  or badly shaped body); `POST /api/orders/<id>/lookup-code` signed out → 401, staff and owner → 200.
  **Off limits, proved again:** a signed-out request to cancel or refund still gets 401, and no
  lookup request changes the order or its history.
- `tests/desk.ts`: helpers as needed.
- Visual check of `/track`, the order page and the sign-in page in all five window sizes.

## Pipeline

Byte → Pixel → Lens + Shield-quick (parallel) → Test → Flow (`feat/order-lookup-20261225`, PR into `main`).
Retries per `retry_policy.md`, starting at `retry: 0`.

## Verification

1. `npm test`, `npm run typecheck`, `npm run build` all pass.
2. Nova uses it: seed `/tmp/order-desk-try.db`, dev server on port 3100 (restarted after the
   migration), Playwright from a temp folder outside the repo:
   - Theo (staff) makes a code for an order and sees it once. Signed out, in a fresh browser,
     `/track` with that number and code shows the order with no names and no history.
   - The same code with another order number → "couldn't find". 11 wrong tries → "Too many tries".
   - Nadia makes a new code; the old one stops working.
3. Stop the dev server by its port.

## Fix round 1 (after Lens and Shield-quick, both PASS on tree acd52b7229a0)

- Byte: the per-order-number limit above (replaces `clientAddress`, which goes); `makeLookupCode`
  reads the order once inside its transaction and returns `{ order, code }`; codes longer than 32
  characters → 400; `Cache-Control: no-store` on both new routes. Migration entry 3 has never
  shipped (nothing is committed), so it is changed in place rather than adding entry 4; the
  throwaway `/tmp/order-desk-try.db` is deleted and seeded again.
- Pixel: `'Copied.'` becomes a named constant.
- Lens and Shield-quick run again on the result.
- For the full audit before release: the write lock taken by every lookup, security headers on
  `/track`, CSRF beyond `SameSite=Lax`, and whether to hash codes with a server secret (a new
  environment variable, so the director's call).

## Not in this plan

- The website making codes and putting them in its confirmation email.
- A rate limit on sign-in (it has none today; worth its own small task).
