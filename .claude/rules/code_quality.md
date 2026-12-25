# Code Quality Rules

Every builder writes to these rules and Lens reviews against them. Edit the
table to match your house style; the agents read this file, not a copy of it.

| Rule | Standard |
|------|----------|
| Naming | Full descriptive words — `user` not `usr`, `handleSubmit` not `fn` |
| Conventions | `camelCase` variables/functions, `PascalCase` classes/types/components, `SCREAMING_SNAKE_CASE` constants |
| Function size | Small and single-purpose — aim for 30 lines or fewer |
| Nesting | At most 3 levels — refactor to early returns or extracted functions |
| Magic values | No magic numbers or strings — use named constants |
| Comments | Explain *why*, not *what* |
| Exports | Every exported function and class has a one-line doc comment |
| Personal names | Never in code (see below) |

## No personal names in code

Never write a developer, manager, customer or agent-persona name into comments,
TODOs, doc comments, docstrings or string literals. Write the reason, not who
asked for it. Attribution belongs in version control history, not in source.

- Wrong: `// hidden because the manager asked`   `// TODO(Byte): refactor`
- Right: `// Hidden until the vendor API ships the field`   `// TODO: refactor once the contract is stable`

Lens raises a personal name in a diff as a Medium finding.

## Reasoning lives where it is used

A rule that must survive future edits belongs on the constant or function it
governs, as a comment, not only in a commit message. A commit body is read once
at merge; a comment is read by every later editor.
