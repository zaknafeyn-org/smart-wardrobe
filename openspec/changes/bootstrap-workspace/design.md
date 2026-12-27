## Context

ADR 0002 sets pnpm + Turborepo with feature folders and dependency checks. ADR 0004/0005 keep Supabase backend code in the repo. Phase 0 proved the pure placement math and Konva portability (docs/PROGRESS.md).

## Goals / Non-Goals

Goals: clean clone installs from the lockfile, builds, and passes a seeded smoke test with no secrets. Non-goals: auth, real schema (phase 2+), UI kit (phase 3), image worker (phase 5), Konva renderer package code (phase 7).

## Decisions

- **Packages that exist now:** `config` (tsconfig/eslint/prettier), `domain` (placement schema, validation, serialization, draw math: no framework imports), `database` (generated types and typed adapters), `outfit-editor` (view transform, gestures, history, pure for now). `ui` and `image-processing` are deferred to phases 3 and 5 because they would be empty boundaries today (ADR 0002 review note).
- **Boundaries:** ESLint `no-restricted-imports`: domain imports no framework or Supabase; `apps/web` components import neither `@supabase/supabase-js` nor `@smart-wardrobe/database` internals (only feature hooks call repositories); features import each other only via `index.ts`.
- **Backend smoke:** baseline migration creates `app_meta(key, value)` with RLS enabled and a read-only policy for anon/authenticated, seeded with `schema_version`. The web shell reads it through `database` adapter and a `features/health` hook. Replaced by real schema in phase 2.
- **Types:** `supabase gen types typescript --local` writes `packages/database/src/types.generated.ts`; `db:types:check` regenerates and diffs.
- **OpenSpec:** pinned `@fission-ai/openspec@2.4.2` devDependency, `pnpm exec openspec`.
- **Prototype:** `prototypes/mobile-editor` stays outside the workspace and outside lint/format until deleted after phase 7 proves the carried-over code.

## Risks / Trade-offs

Docker image pulls make the first `supabase start` slow; CI caches nothing initially. Generated types depend on the pinned CLI version. The GitHub Actions workflow cannot be executed locally, so it is verified only by YAML review until pushed.
