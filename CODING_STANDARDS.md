# Coding Standards

Rules checked by `/code-review`. Tooling-enforced rules live in `biome.json` (formatting, import order, lint, Tailwind class order) and `packages/config/tsconfig.base.json` (strict, `noUncheckedIndexedAccess`, unused locals/params), not here.

## Domain

### DOM-1: Name domain concepts with the glossary terms

- **Severity**: hard
- **Applies to**: all
- **Why**: `GLOSSARY.md` files fix the vocabulary; synonyms listed under `_Avoid_` (wiki, page, setting, fork, DM, AI…) blur concepts across Lore and Play.
- **Example**: `docs/contexts/lore/GLOSSARY.md:9`, `docs/contexts/play/GLOSSARY.md:13`

### DOM-2: Keep Lore out of Postgres

- **Severity**: hard
- **Applies to**: `packages/db/**`, `packages/api/**`
- **Why**: ADR 0001 makes git-backed markdown files the Lore source of truth; Lore content columns or tables break it. Lore is read and written only through `LoreStore`.
- **Example**: `packages/db/src/schema/campaign.ts:20`

## Language

### LNG-1: Write UI copy in French, everything else in English

- **Severity**: hard
- **Applies to**: `apps/web/**`
- **Why**: Players see French; code, comments and API error messages stay English so tooling and contributors share one language.
- **Example**: `apps/web/src/components/hub.tsx:31`

## Errors

### ERR-1: Build tRPC errors through one shared helper

- **Severity**: judgement
- **Applies to**: `packages/api/src/routers/**`
- **Why**: Inline `new TRPCError({...})` repeats code/message plumbing; new code must not add more of it (existing sites migrate opportunistically).
- **Example**: `packages/api/src/routers/campaign.ts:22`

### ERR-2: Throw typed Lore errors and map them to tRPC codes in one place

- **Severity**: hard
- **Applies to**: `packages/lore/**`, `packages/api/**`
- **Why**: Dedicated `Error` subclasses let the API translate by `instanceof` in `loreCall`; matching on message strings is brittle.
- **Example**: `packages/lore/src/errors.ts:5`, `packages/api/src/routers/world.ts:31`

## Layout

### LAY-1: Import across packages by name, within web by `@/`

- **Severity**: hard
- **Applies to**: all
- **Why**: `@gardiens/*` for cross-package imports and `@/` inside `apps/web` keep package boundaries explicit; no `../../` hops across packages.
- **Example**: `apps/web/src/components/hub.tsx:1`, `apps/web/src/components/hub.tsx:8`

### LAY-2: Name files in kebab-case and reuse `@gardiens/ui` primitives

- **Severity**: judgement
- **Applies to**: `apps/web/**`, `packages/**`
- **Why**: One naming scheme, and one place for shared UI primitives instead of per-feature copies.
- **Example**: `apps/web/src/components/character/sheet-editor.tsx`, `apps/web/src/components/hub.tsx:1`

## Configuration

### CFG-1: Read environment through varlock-declared env modules

- **Severity**: hard
- **Applies to**: `apps/**`, `packages/**`
- **Why**: Env schemas (`.env.schema`) are the contract; ad-hoc `process.env` reads bypass validation. Existing exceptions are noted, not a precedent.
- **Example**: `apps/server/src/env.server.ts`

## Logging

### LOG-1: Keep `console.*` out of library packages

- **Severity**: judgement
- **Applies to**: `packages/**`
- **Why**: Only server startup and scripts report to the console; libraries throw or return.
- **Example**: `apps/server/src/services.ts:23`

## Testing

### TST-1: Ship a colocated `bun:test` test with new behaviour

- **Severity**: hard
- **Applies to**: `apps/**`, `packages/**`
- **Why**: Tests live next to the source as `*.test.ts(x)`; a behaviour change without one leaves CI (`bun test`) blind. API tests use `fakeDb` with `appRouter.createCaller`.
- **Example**: `packages/api/src/routers/campaign.test.ts:10`, `packages/api/src/routers/campaign.test.ts:23`

## Comments

### CMT-1: Document the why of exported APIs and every lint suppression

- **Severity**: judgement
- **Applies to**: all
- **Why**: Non-obvious exports carry a JSDoc stating the rule; each `biome-ignore` states its reason after the colon.
- **Example**: `packages/api/src/routers/campaign.ts:20`, `apps/web/src/components/lore/editor-pane.tsx:41`

## Smell overrides

None recorded: the Fowler smell baseline applies unchanged.
