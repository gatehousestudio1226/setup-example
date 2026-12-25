# Gate Skip Matrix

Gates that should NOT run for trivial change types. Nova classifies each task
against this table when writing the plan and records the result as an
`Applicable gates:` line. Flow uses the same table for diffs that arrive
without a plan.

| Change type | Lens | Shield | Test |
|---|---|---|---|
| Docs-only (`*.md` only, outside `.claude/`) | run | skip | skip |
| Config-only (`*.json` / `.env.example` / `*.yml`) | run | run | skip |
| Test-only (`tests/**`, `**/*.spec.*`, `**/*.test.*`) | run | skip | run |
| Agent / rules / hooks meta (only `.claude/**` changed) | skip | skip | skip |
| UI-only (no API change, no schema change) | run | run | run |
| Full feature (API + UI + schema) | run | run | run |

**Why `.claude/**` skips every gate:** agent definitions, hooks and rules have
no runtime effect on the product, no compiled output and no test coverage.
Running three gates on a three-line prompt edit is pure overhead. Review those
changes yourself.

**Why config still gets Shield:** a config change is where CORS, auth secrets
and debug flags live.

## How a gate applies this

Each gate does this first:

1. Read the plan file's `Applicable gates:` line (`.claude/plans/plan-<task>.md`).
2. If it is not in the list, pass straight through with `status: skipped`.
3. Otherwise run normally.

## Plan line format

```
Applicable gates: Lens, Shield, Test
```
