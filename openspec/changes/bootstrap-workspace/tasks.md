## 1. Workspace

- [x] 1.1 Pin toolchain, create pnpm workspace, Turborepo, shared config package and root scripts.
- [x] 1.2 Move proven pure prototype code into `packages/domain` and `packages/outfit-editor` with its tests.
- [x] 1.3 Create `apps/web` shell with a health feature reading seeded data through `packages/database`.

## 2. Backend

- [x] 2.1 Add local Supabase config, baseline migration, synthetic seed and pgTAP smoke test.
- [x] 2.2 Reset twice, generate types, and add the types-check script.

## 3. Verification

- [x] 3.1 Enforce import boundaries with failing-case tests; enable strict OpenSpec validation script.
- [x] 3.2 Add PR CI workflow and `.env.example`.
- [ ] 3.3 Run the full pipeline and a seeded e2e smoke test; record evidence in docs/PROGRESS.md.
