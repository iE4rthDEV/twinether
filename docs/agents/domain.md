# Domain Docs

Use these domain docs when exploring the codebase with engineering skills.

## Before exploring, read these

- **`CONTEXT.md`** at the repo root, or
- **`CONTEXT-MAP.md`** at the repo root if present. It lists one `CONTEXT.md` per context. Read each relevant file.
- **`docs/adr/`** for ADRs relevant to your work. In multi-context repos, also check `src/<context>/docs/adr/` for context-scoped decisions.

If any of these files are missing, **proceed silently**. Don't report them as missing or suggest creating them upfront. The `/domain-modeling` skill (via `/grill-with-docs` and `/improve-codebase-architecture`) creates them when terms or decisions are resolved.

## File structure

Single-context repo (most repos):

```
/
├── CONTEXT.md
├── docs/adr/
│   ├── 0001-event-sourced-orders.md
│   └── 0002-postgres-for-write-model.md
└── src/
```

Multi-context repo (presence of `CONTEXT-MAP.md` at the root):

```
/
├── CONTEXT-MAP.md
├── docs/adr/                          ← system-wide decisions
└── src/
    ├── ordering/
    │   ├── CONTEXT.md
    │   └── docs/adr/                  ← context-specific decisions
    └── billing/
        ├── CONTEXT.md
        └── docs/adr/
```

## Use the glossary's vocabulary

Use domain terms as defined in `CONTEXT.md` throughout your output, including issue titles, refactor proposals, hypotheses, and test names. Don't use synonyms the glossary explicitly excludes.

If the glossary omits a concept, reconsider terms the project doesn't use. Record genuine gaps for `/domain-modeling`.

## Flag ADR conflicts

Explicitly flag any conflict with an existing ADR. Never override it silently.

> _Contradicts ADR-0007 (event-sourced orders) — but worth reopening because…_
