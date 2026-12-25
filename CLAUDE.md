# Order desk

A small back office for a pottery that sells online. The website, a separate app, writes
new orders into a SQLite file; people use the desk to pack them, send them and note who has
paid. The longer story is in [`README.md`](README.md).

Stack: Next.js 16 (App Router), React 19, TypeScript 7 (strict), SQLite through
`node:sqlite`, Vitest 5, plain CSS. Node 24 or newer. Next.js keeps its own notes for coding
agents in this file: @AGENTS.md

## Commands

| Command | What it does |
|---|---|
| `npm install` | Installs. Not `npm ci`: a hook refuses it here |
| `npm test` | Vitest, about a second. One file: `npm test -- tests/orders.test.ts` |
| `npm run typecheck` | Makes the route types, then runs `tsc` |
| `npm run build` | Production build |
| `ORDER_DESK_DB=/tmp/order-desk-try.db npm run seed` | Fills a throwaway database with 12 made-up orders and prints two sign-in codes: Nadia is the owner, Theo is staff |
| `ORDER_DESK_DB=/tmp/order-desk-try.db npm run dev -- -p 3100` | Dev server on that database, http://localhost:3100. Not on 3000: the director may have the desk open there |

Work is done when `npm test`, `npm run typecheck` and `npm run build` all pass. GitHub runs
the same three on every pull request, on Linux, and sends test calls to the hooks.

## Where things are

| Path | What is in it |
|---|---|
| `app/orders/`, `app/sign-in/` | Pages: server components that read through `lib/` |
| `app/api/` | API routes. Every change to data goes through one |
| `components/` | React components. `OrderActions.tsx` holds the buttons for one order, on both pages |
| `lib/orders.ts` | The rules of the desk: what an order can do next, and who may do it |
| `lib/http.ts` | `orderRoute`, the wrapper around every route under `/api/orders/[id]` |
| `lib/auth.ts`, `lib/session.ts` | Users, sign-in codes, sessions, `requireUser` for pages |
| `lib/db.ts` | The connection, `MIGRATIONS`, `transaction` |
| `tests/` | Vitest. `tests/desk.ts` has the helpers: `freshDesk`, `addOrder`, `requestAs` |
| `.github/` | The check that runs on GitHub. `hook-check.mjs` sends the test calls |

## How this code does things

- **Rules live in `lib/orders.ts`.** Pages and routes call it and hold no SQL. A broken rule
  throws an `OrderError`: a code, and a sentence for the person at the screen.
- **Who may do what is checked in `lib/orders.ts`,** inside the transaction. Hiding a button
  is not a check.
- **A route under `/api/orders/[id]` is a few lines inside `orderRoute`.** The wrapper checks
  the session, answers `{ "order": … }`, and turns an `OrderError` into
  `{ "error": { "code", "message" } }` with 400, 403, 404 or 409.
- **Every change to an order adds a line to its history** with `addEvent`, in the same
  transaction.
- **Money is whole cents** everywhere (`totalCents`). Only `formatCents` makes dollars.
- **Tables change by adding an entry to `MIGRATIONS`.** Never edit an entry that is already
  there. Restart the dev server afterwards: its connection survives a hot reload.
- **Dates** are ISO strings in UTC, shown with `formatDay`.
- **Files in `lib/` import each other with the ending** (`./db.ts`), because Node runs
  `scripts/seed.ts` without a build. Everything else uses `@/lib/...`.
- **Pass plain values to client components, not rows.** Rows from `node:sqlite` have no
  prototype, and React refuses them.
- **Styling is plain CSS** in `app/globals.css`, with the colours at the top. No CSS framework.
- No semicolons, single quotes, two spaces.

## Off limits

- **Only the owner may cancel an order or give money back.** Staff must never be able to, and
  a test has to prove it for every new way of doing either.
- **No new package without the director's yes.** Say in the plan what it is for.
- **Leave `data/` alone.** It can hold a copy of the real orders, and `npm run seed` empties
  it. Use the throwaway database from the commands above.

<!-- BEGIN:gatehouse -->

## Agent team (Gatehouse)

How the team works in this repository: @.claude/gatehouse/instructions.md

<!-- END:gatehouse -->
