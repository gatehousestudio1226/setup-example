#!/bin/bash
# PreToolUse (Agent|Task) hook — a reminder at the moment a builder is spawned: it
# needs a plan and a go before it starts.
# Advisory only: it adds context and never blocks a spawn.

# python3 may not start in this folder (asdf, an old pyenv): then the system's own does the work.
PYTHON=python3; "$PYTHON" -I -S -c '' 2>/dev/null || PYTHON=/usr/bin/python3
INPUT=$(cat)
SUBAGENT=$(printf '%s' "$INPUT" | "$PYTHON" -I -S -X utf8 -c '
import json, sys
try:
    print((json.load(sys.stdin).get("tool_input") or {}).get("subagent_type", ""))
except Exception:
    print("")
' 2>/dev/null)

case "$SUBAGENT" in
  backend-dev|ui-designer)
    MESSAGE="BUILDER CHECK — before this builder starts, confirm: (1) a plan exists in .claude/plans/ and the director said go, (2) the prompt names the project, the files and the acceptance criteria, (3) Flow owns the branch and commit. If any is missing, stop and fix that first." ;;
  *)
    exit 0 ;;
esac

"$PYTHON" -I -S -X utf8 - "$MESSAGE" <<'PY'
import json, sys
print(json.dumps({"hookSpecificOutput": {"hookEventName": "PreToolUse", "additionalContext": sys.argv[1]}}))
PY
exit 0
