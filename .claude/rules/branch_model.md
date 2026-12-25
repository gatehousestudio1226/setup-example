# Branch Model

| Branch | Who moves it |
|---|---|
| `main` | The director, by merging a pull request — never an agent |
| `<type>/<description>-YYYYMMDD` | Flow creates one per task from the latest `origin/main` |

The pipeline ends at a pull request into `main`. Merging, releasing and deploying
are always the director's call and are never raised by an agent as a to-do.

## Changing the names

- Integration branch: replace `main` in this file,
  `.claude/gatehouse/instructions.md`, `.claude/gatehouse/team.md` and
  `.claude/agents/git_workflow.md`.
- Protected branches: set `GATEHOUSE_PROTECTED_BRANCHES` (space separated) in the
  `env` block of `.claude/settings.json`, e.g.
  `"env": { "GATEHOUSE_PROTECTED_BRANCHES": "main release production" }`.
  Unset, the hook protects `main master staging production`.

## Branch names

`<type>/<short-description>-YYYYMMDD` — the date stops a new session colliding
with an old branch of the same name.

| Type | When |
|---|---|
| `feat/` | New feature or endpoint |
| `fix/` | Bug fix |
| `refactor/` | Restructure, no behaviour change |
| `chore/` | Dependencies, config, tooling |
| `docs/` | Documentation only |

## Commits

Conventional commits: `<type>: <short description>`, blank line, optional body
explaining what changed and why. The message describes the change, not who or
what produced it.
