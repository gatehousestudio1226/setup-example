# Tech Stack

| Layer | This repository |
|---|---|
| App | Next.js 16, App Router, React 19 server components. Client components only for buttons and forms |
| Language | TypeScript 7, strict. Only syntax that Node can strip: no enums, no parameter properties |
| Data | SQLite through Node's own `node:sqlite`. No ORM, no query builder |
| Sign-in | Our own, in `lib/auth.ts`: hashed codes, a session cookie. No auth library |
| Styles | Plain CSS in `app/globals.css` |
| Tests | Vitest 5, with the database in memory. No browser test tool |

Keep to these. A second way of doing something that is already here (an ORM, a CSS
framework, a form or fetch library) is a new package, so it needs the director's yes first.

**Looking at a page.** There is no browser tool in this repository on purpose. Run Playwright
from a temporary folder outside it, against the dev server on a throwaway database, so that
`package.json` and `package-lock.json` stay as they are.

## Folder ownership

Builders stay inside their own folders. A gate's `fixer:` is the owner of the folder.

| Agent | Writes |
|---|---|
| Byte (`backend-dev`) | `lib/**`, `app/api/**`, `scripts/**` |
| Pixel (`ui-designer`) | `app/**` except `app/api/**`, `components/**` |
| Test (`tester`) | `tests/**` |

A change to `package.json`, `next.config.ts`, `tsconfig.json` or `.github/` is named in the
plan first.
