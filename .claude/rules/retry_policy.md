# Retry and Escalation Policy

All gate agents (Lens, Shield, Test) follow the same rule, so every
failure path is predictable: at most two automatic fix rounds, then a human.

## Rule

Read `retry` from the incoming HANDOFF CONTEXT:

| retry value | Action |
|---|---|
| `0` or `1` | Increment by 1 and send the issues list back to the fixer |
| `2` | Escalate to Nova with the issues — do NOT send to the fixer again |

Nova then reports the block to the director, who decides: re-scope, abort, or
fix by hand. If work continues, Nova restarts the chain with `retry: 0`.

## HANDOFF CONTEXT carries `retry`

Every handoff includes:

```
retry: <0 | 1 | 2>
```

Carry the value forward unchanged; only the gate that blocks increments it.

## Fixer selection

| Gate | Fixer on BLOCKED |
|---|---|
| Lens, Shield | The builder whose file the issue is in (Byte or Pixel) |
| Test | The builder whose file is wrong, if product code is at fault; Test itself if the test code is wrong |

The gate names that builder in each issue, as `fixer:`.

**Two builders in one task.** The last builder in the chain runs the gates for
the whole change, so it also receives issues in the other builder's files. It
fixes the issues in its own files, leaves the other files alone, ends its turn
and returns the rest unchanged, `fixer:` and `retry` included. The builder named
there fixes them and runs both gates again for the whole change:

- Byte spawned Pixel: Byte receives the issues and is the fixer.
- Nova spawned the builders one by one: Nova spawns the `fixer:` with the issues.

One round is one round, however many builders take part in it.
