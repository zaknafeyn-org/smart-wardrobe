# Smart Wardrobe

Private online wardrobe. See `PRODUCT_SPEC.md`, `IMPLEMENTATION_PLAN.md`, `docs/` and `openspec/`. What works so far, with evidence, is in `docs/PROGRESS.md`.

## Prerequisites

- **Node 22.18** (`.nvmrc`; `nvm use`). The repo refuses other majors (`engines`).
- **pnpm 10.12.1** through Corepack: `corepack enable`.
- **Docker** running. The local backend (Postgres 17, Auth, Storage, Edge Functions) is the Supabase CLI stack, which runs in containers. The CLI itself is a dev dependency, so use `pnpm exec supabase …`.
- About 4 GB of free memory for the stack plus the browsers.

Everything runs locally and needs no account, secret or paid service. Never put real keys in the repo.

## 1. Install

```sh
pnpm install --frozen-lockfile
pnpm --filter @smart-wardrobe/web exec playwright install chromium webkit   # browsers for the e2e tests
```

## 2. Start the local backend

```sh
pnpm exec supabase start      # first run pulls images; prints the local URLs and keys
pnpm exec supabase db reset   # applies supabase/migrations and supabase/seed.sql
```

Run `pnpm exec supabase db reset` again after you change or add a migration; tests run against what is applied, not against the files.

Useful commands: `pnpm exec supabase status` (URLs and keys), `pnpm exec supabase stop` (stop the stack), `pnpm db:types` (regenerate `packages/database/src/types.generated.ts` after a migration), `pnpm db:types:check` (fails if they drift).

Local defaults: API `http://127.0.0.1:54321`, Postgres `127.0.0.1:54322`, Studio and the other ports are printed by `supabase status`.

The seed adds two synthetic allowlist entries (`operator@example.test` as admin, `member@example.test` as user). Only allowlisted addresses can become members.

## 3. Configure the web app

`.env.example` shows the two public variables the app reads:

```
VITE_SUPABASE_URL=http://127.0.0.1:54321
VITE_SUPABASE_PUBLISHABLE_KEY=<local publishable key from `supabase status`>
```

You normally do not copy them anywhere: `scripts/local-env.mjs` reads the running local stack and injects them (and the test-only database URL and service key) into any command you wrap with it. It **refuses non-local Supabase URLs**.

## 4. Run the app

Uploads, replacements and previews go through Edge Functions, so serve them in a second terminal:

```sh
pnpm exec supabase functions serve
```

The `resolve-share` function (public share links) is one of them, and it needs no sign-in. If `supabase start` was already running when a new function directory appeared, the stack answers "Function not found" for it: keep `functions serve` running (as above) or restart the stack.

Then start the app with the local environment injected, and the password test login enabled:

```sh
VITE_TEST_LOGIN=1 node scripts/local-env.mjs pnpm --filter @smart-wardrobe/web dev
```

Open the printed address (Vite's default is `http://localhost:5173`). Google sign-in is not configured locally. With `VITE_TEST_LOGIN=1` the sign-in screen shows a **test email and password** form instead. Create a member by hand:

1. Allow an address. The seed already allows `member@example.test` and `operator@example.test`; for another, run in Studio's SQL editor (`http://127.0.0.1:54323`) or any Postgres client (`postgresql://postgres:postgres@127.0.0.1:54322/postgres`):
   `insert into public.allowlist (email_normalized) values ('me@example.test');`
2. Create its password login once (email confirmation is off locally). The form only signs in, so create the user through the local Auth API:

   ```sh
   node scripts/local-env.mjs sh -c 'curl -s -X POST "$VITE_SUPABASE_URL/auth/v1/signup" \
     -H "apikey: $VITE_SUPABASE_PUBLISHABLE_KEY" -H "Content-Type: application/json" \
     -d "{\"email\":\"member@example.test\",\"password\":\"local-test-password-1\"}"'
   ```

3. Sign in with that email and password in the test form. A non-allowlisted address is refused by design.

`VITE_TEST_LOGIN` is development and test only: production builds reject it. Use synthetic `@example.test` addresses and generated images; do not commit personal photos.

## 5. Check everything

See the [testing guide](docs/TESTING.md) for more details.

Fast checks that need no backend:

```sh
pnpm format:check && pnpm lint && pnpm typecheck
pnpm test                 # unit tests in every package
pnpm test:coverage        # same, with the coverage gates
pnpm build
pnpm spec:validate        # OpenSpec changes and specs
```

Checks that need the local stack (`supabase start` and `db reset` first):

```sh
pnpm db:test              # pgTAP: RLS, rules, accounting, lifecycle (supabase/tests/database)
pnpm db:types:check       # generated types match the migrations
pnpm test:integration     # the real API, functions and storage (packages/database)
pnpm test:e2e             # Playwright, Chromium and WebKit, against the local stack only
```

Notes for the integration and e2e runs:

- `pnpm test:integration` starts `supabase functions serve` itself when nothing answers, and stops only what it started. If you already serve functions, it reuses them.
- `pnpm test:e2e` runs from `apps/web` through `local-env.mjs`, starts Vite on port **5174** with `VITE_TEST_LOGIN=1`, creates its own synthetic members and cleans up after itself. Run one file or browser with `cd apps/web && node ../../scripts/local-env.mjs pnpm exec playwright test publish --project=chromium`.
- Screenshot baselines are macOS-rendered; they are skipped on Linux.
- WebKit stands in for Safari. It is **not** a physical iPhone; checks that need a real device are listed per phase under "pending physical tests" in `docs/PROGRESS.md`.
- If a database test fails after you changed a migration, run `pnpm exec supabase db reset` and retry before debugging.
- When you are done: `pnpm exec supabase stop`.

## Repository layout

| Path                        | What                                                                                                                                                       |
| --------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `apps/web`                  | React + Vite PWA; features under `src/features`, e2e under `e2e`                                                                                           |
| `packages/domain`           | Pure composition rules                                                                                                                                     |
| `packages/outfit-editor`    | Editor math and history                                                                                                                                    |
| `packages/image-processing` | Resize, WebP encoding and preview rendering in workers                                                                                                     |
| `packages/transfer`         | ZIP and manifest.csv reading with safety limits, label matching, the import plan, exports, the backup schema and restore planning (pure, runs in a worker) |
| `packages/database`         | The typed client for the Supabase API, plus integration tests                                                                                              |
| `packages/ui`, `config`     | Shared components and tooling configuration                                                                                                                |
| `supabase`                  | Migrations, pgTAP tests, Edge Functions, seed                                                                                                              |
| `openspec`                  | Specs and change records; work through `pnpm exec openspec` (pinned CLI)                                                                                   |
| `prototypes/mobile-editor`  | The archived phase 0 harness, outside the workspace                                                                                                        |

React components never call Supabase directly: they use feature hooks (`.ts`), which call `packages/database`. The lint rules enforce this.
