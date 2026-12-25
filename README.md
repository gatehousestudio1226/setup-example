# Order desk

> **This is a made-up app.** Claude, Anthropic's AI, wrote it for
> [Gatehouse Studio](https://gatehouse-studio.pages.dev) so that you can see what our
> [Claude Code setup service](https://gatehouse-studio.pages.dev/claude-code-setup)
> delivers before you pay for it. The shop, the people and the orders are invented. It is
> an example to read, not a finished product.
>
> - The `main` branch is the app as a buyer would bring it, before we touch it. Only the
>   check in `.github/` is there for this example.
> - [Pull request 1](../../pull/1) is our Starter delivery for it: an agent team, a
>   `CLAUDE.md` written for this code, and safety hooks.
> - [Pull request 2](../../pull/2) is that team doing one real job, "Add a refund button
>   to the orders page", with what its review and security gates said.
> - [Pull request 3](../../pull/3) is a second job for the team, "Let customers look up
>   their order without signing in". It opens the app to strangers, so the security check
>   has something to do. It showed us a fault in our own kit.
> - [Pull request 4](../../pull/4) is the same job again, after we fixed that fault.

A small back office for a pottery that sells online. The website, a separate app, writes
new orders into a SQLite file. The desk is where people pack them, send them and note who
has paid.

## What it does

- **Orders page:** every order, newest first, with a filter for each status and buttons
  for the next step.
- **Order page:** one order with its items, its total, and a history of who did what.
- **Statuses:** new, then packed, then sent. An order can be cancelled until it is sent.
- **Payments:** the desk only notes that an order has been paid. The money itself moves
  through the card terminal or the bank.
- **Refunds:** the owner can note that the whole order total went back to the customer. Like
  a payment, a refund is only noted; the money goes back through the card terminal or the bank.
- Dates and times are in UTC.

| | Staff | Owner |
|---|---|---|
| Pack, send, record a payment | yes | yes |
| Cancel an order | no | yes |
| Record a refund (the whole order) | no | yes |
| Make a lookup code for a customer | yes | yes |

## Customers

Customers can look up an order at `/track`, without signing in, with the order number and
a lookup code. They see the day it was placed, its status, the items, the total and whether
it is paid; never the history, staff names, their name or their town. For now the codes come
from the desk: staff or the owner make one on the order page and send it to the customer. A
new code replaces the old one, which stops working at once. After 10 wrong tries for one
order number in 15 minutes, lookups of that number wait until the 15 minutes are up.

## Run it

You need Node 24 or newer. SQLite comes with Node, so there is no database to install.

```bash
npm install
npm run seed     # fills data/order-desk.db with 12 made-up orders, prints two sign-in codes
npm run dev      # http://localhost:3000
```

`npm run seed` empties the database first and prints new codes every time. To keep the file
somewhere else, copy `.env.example` to `.env.local` and change the path.

## Check it

```bash
npm test             # Vitest: the rules, sign-in and the API routes
npm run typecheck
npm run build
```

GitHub runs the same on every pull request, on Linux with Node 24. If the branch has safety
hooks for Claude Code in `.claude/hooks/`, a second job sends them 16 calls an agent might
make and prints what they answer. To run that part yourself: `node .github/hook-check.mjs`.

## Where things are

| Folder | What is in it |
|---|---|
| `app/` | Pages, and the API routes under `app/api/` |
| `components/` | React components |
| `lib/` | The rules and the database: `orders.ts`, `auth.ts`, `db.ts` |
| `scripts/seed.ts` | The made-up orders |
| `tests/` | Tests. They use a database in memory, never your file |
| `.github/` | The check that runs on every pull request |
| `AGENTS.md` | Notes for coding agents. Next.js writes its own part when the dev server starts |

To change a table, add an entry to `MIGRATIONS` in `lib/db.ts` and restart the server.

## Licence

The app is MIT, see [LICENSE](LICENSE). The agent team (`.claude/` and the marked block in
`CLAUDE.md`) is not: it comes from our paid kit, licence in `.claude/gatehouse/LICENSE.md`. You
may read it here, but not use it in your own repository unless you buy the kit or a set-up.
Three of its hooks are free, under MIT: https://github.com/gatehousestudio1226/gatehouse-guards.

Gatehouse Studio is an independent business, not part of or endorsed by Anthropic.
