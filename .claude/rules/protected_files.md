# Protected Files and Secrets

## Enforced by hooks

| Hook | Refuses |
|---|---|
| `protect_files.sh` | Edit/Write tool calls on `.claude/hooks/**`, `.claude/settings.json`, `.claude/settings.local.json`, `.claude/protected-paths.txt`, `~/.claude/settings.json`, `~/.claude/settings.local.json`, and any pattern listed in `protected-paths.txt` (path resolved, case ignored) |
| `block_secret_reads.sh` | Commands and tool calls that read `.env` / `.env.*` / `.env-*` / `*.env` (not `.example` / `.sample` / `.template`), private keys, keystores, `.netrc`, `.pgpass`, `.git-credentials`, `~/.aws/credentials` — via Read, Grep, Glob or Bash, including `--env-file`; recursive `grep` without an `--exclude` covering every `.env` file; `rg`/`ag` with `--hidden`/`-u` and no `.env` exclusion; `git grep --no-index`. `rm`, `touch`, `chmod` and `git rm` are allowed |
| `block_protected_push.sh` | Agent pushes it can see would move a protected branch (default `main`, `master`, `staging`, `production`, any letter case; run-time branch names other than the current-branch idioms), `gh pr merge`, and `gh api` merge endpoints |
| `block_process_and_install.sh` | `pkill -f`, `killall node`, kill-by-name pipelines (stop by port instead); `npm ci` in a main checkout; `npm install` / `nuxi prepare` in a main checkout while your Nuxt, Vite or Next.js dev server is running from it. Adding a package is not blocked unless that server is running |
| all Bash hooks | A command too long or tangled to check in time (over 64 KB, over 64 heredocs) — split it |

These hooks are guardrails for ordinary slips, not a wall against a
determined agent.

The hooks and `settings.json` can still be changed through Bash. That is a
speed bump against an accidental edit, not a wall against a determined one —
review any change to them yourself.

## Adding your own protected files

Create `.claude/protected-paths.txt` with one extended regular expression per
line, matched against the file path. Lines starting with `#` are ignored.

```
# generated artefacts nobody should hand-edit
(^|/)openapi\.generated\.json$
(^|/)CHANGELOG\.md$
```

## Never read

Whatever the task, agents never read:

- `.env`, `.env.*`, `*.env` — environment files (`.env.example` is fine)
- `*.key`, `*.pem`, `*.p12`, `*.pfx`, keystores, SSH private keys
- credential stores, password files, cloud provider credential files

The hook refuses the names it can see written in a command. Other credential
files (`.npmrc`, `*.tfvars`, Docker or `gh` config) and any name built at run
time are covered by this rule alone.

If a task needs a variable's name, read `.env.example`. If it needs the value,
ask the director to supply it at run time.
