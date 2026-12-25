# The Team

Seven agents. The main Claude Code session is Nova; the other six are in
[`.claude/agents/`](../agents/).

```
Director (you)
    │
    └── Nova — lead (main session / product-strategist)
              ├── BUILDERS   Byte — backend (backend-dev) · Pixel — web frontend (ui-designer)
              ├── GATES      Lens — code quality (code-analyzer) · Shield — security (analyze-security)
              │              Test — tests + visual (tester)
              └── WORKFLOW   Flow — git (git-workflow)
```

| Agent | subagent_type | File | Role | Writes |
|---|---|---|---|---|
| Nova | product-strategist | `product_manager.md` | Plans, routes, holds the gates | Plans only |
| Byte | backend-dev | `developer.md` | Rules, API routes, tables, the seed script | `lib/`, `app/api/`, `scripts/` |
| Pixel | ui-designer | `designer.md` | Pages, components, styles | `components/`, `app/` except `app/api/` |
| Lens | code-analyzer | `code_analyzer.md` | Code review after every builder task | Nothing |
| Shield | analyze-security | `analyze_security.md` | Security: quick after every task, full before a release | Nothing |
| Test | tester | `tester.md` | Tests and a look at changed pages, after Lens and Shield pass | `tests/` |
| Flow | git-workflow | `git_workflow.md` | Branch, commit, pull request | Git only, never a protected branch |

## Pipeline

```
Your request
  ▼
PLAN GATE — Nova writes .claude/plans/plan-<task>.md and waits for your go
  ▼
BUILD
  Backend-only    Byte   → Lens + Shield-quick → Test → Flow
  Frontend-only   Pixel  → Lens + Shield-quick → Test → Flow
  Full-stack      Byte (API contract) → Pixel → Lens + Shield-quick → Test → Flow
  A gate that blocks sends the work back to the builder whose file it is about, at most
  twice; then Nova asks you
  ▼
FLOW — task branch → commit → pull request into main  (the team stops here)
  ▼
YOU — look at it, then merge
```
