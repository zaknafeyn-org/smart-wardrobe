## Why

Phase 1 turns the proven phase 0 prototype into a reproducible workspace so every later phase has shared checks, a local backend and enforced boundaries.

## What Changes

- pnpm + Turborepo workspace with pinned Node, pnpm and CLIs, plus `apps/web` shell and `packages/{config,domain,database,outfit-editor}`.
- Local Supabase config, a baseline migration, synthetic seed, generated types and a pgTAP smoke test.
- Root scripts matching `docs/TESTING.md`, import-boundary lint rules and a GitHub Actions PR workflow.
- Move only proven prototype code (pure serializer, geometry, gestures, history) out of `prototypes/mobile-editor`.

## Capabilities

### New Capabilities

- `workspace-tooling` — reproducible install, build, check and local-backend contract.

### Modified Capabilities

None. Approved product requirements are unchanged.

## Impact

New workspace manifests, lockfile, CI workflow, `supabase/` directory and moved pure modules. No production credentials, no deployment, no product behavior beyond a seeded health read.
