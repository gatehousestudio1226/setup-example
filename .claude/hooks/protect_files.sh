#!/bin/bash
# PreToolUse (Edit|Write|MultiEdit|NotebookEdit) hook — refuses edits to the
# team's own safety net and to any path the project lists as protected.
#
# Always protected: any .claude/hooks/ folder, this project's
# .claude/settings.json, .claude/settings.local.json and
# .claude/protected-paths.txt, and the user-level ~/.claude/settings.json and
# ~/.claude/settings.local.json, because one edit there could unregister (or
# disable) every other safety hook. The path is resolved first (relative to the project,
# links followed, '..' and '//' folded) and compared without regard to case,
# since macOS and Windows file systems ignore case.
# Project additions: .claude/protected-paths.txt, one extended regex per line,
# matched against the raw path, the resolved path and the project-relative
# path ('#' starts a comment).
#
# Bash can still write these files, so this is a speed bump against an
# accidental edit, not a wall. Exit 2 shows the agent stderr only.

INPUT=$(cat)
ROOT="${CLAUDE_PROJECT_DIR:-$PWD}"

# Prints: verdict line ("protected" or "check"), then the paths to match.
# -I -S: nothing that lies in the project can take the place of a Python module. -X utf8: a
# path may hold letters that the language setting of the shell does not have. If python3 does
# not start here (asdf, an old pyenv), the system's own does the work.
PYTHON=python3; "$PYTHON" -I -S -c '' 2>/dev/null || PYTHON=/usr/bin/python3
RESULT=$(printf '%s' "$INPUT" | "$PYTHON" -I -S -X utf8 -c '
import json, os, sys
root = sys.argv[1]
try:
    tool_input = json.load(sys.stdin).get("tool_input") or {}
except Exception:
    tool_input = {}
raw = tool_input.get("file_path") or tool_input.get("notebook_path") or ""
if not isinstance(raw, str) or not raw:
    sys.exit(0)
home = os.path.expanduser("~")
expanded = raw
for prefix in ("$HOME", "${HOME}"):
    if expanded == prefix or expanded.startswith(prefix + "/"):
        expanded = home + expanded[len(prefix):]
real_root = os.path.realpath(root)
resolved = os.path.realpath(os.path.join(root, os.path.expanduser(expanded)))
folded = resolved.casefold()
claude_dir = os.path.join(real_root, ".claude").casefold()
user_dir = os.path.join(os.path.realpath(home), ".claude").casefold()
always = {os.path.join(claude_dir, name) for name in
          ("settings.json", "settings.local.json", "protected-paths.txt")}
always |= {os.path.join(user_dir, name) for name in ("settings.json", "settings.local.json")}
in_hooks = "/.claude/hooks/" in folded + "/" or folded.startswith(os.path.join(claude_dir, "hooks") + "/")
print("protected" if in_hooks or folded in always else "check")
print(raw)
print(resolved)
if resolved.startswith(real_root + "/"):
    print(resolved[len(real_root) + 1:])
' "$ROOT" 2>/dev/null) || {
  echo "protect_files did not run: no working python3 here, so this edit was NOT checked." >&2; exit 1; }

[ -n "$RESULT" ] || exit 0
VERDICT=$(printf '%s\n' "$RESULT" | head -n 1)
FILE_PATH=$(printf '%s\n' "$RESULT" | sed -n 2p)

refuse() {
  echo "BLOCKED: '$FILE_PATH' is a protected file; see .claude/rules/protected_files.md." >&2
  exit 2
}

[ "$VERDICT" = "protected" ] && refuse

EXTRA_PATTERNS_FILE="$ROOT/.claude/protected-paths.txt"
if [ -f "$EXTRA_PATTERNS_FILE" ]; then
  while IFS= read -r pattern || [ -n "$pattern" ]; do
    case "$pattern" in ''|\#*) continue ;; esac
    printf '%s\n' "$RESULT" | tail -n +2 | grep -qE -- "$pattern" && refuse
  done < "$EXTRA_PATTERNS_FILE"
fi
exit 0
