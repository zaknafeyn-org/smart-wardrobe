# Smart Wardrobe

Private online wardrobe. See `PRODUCT_SPEC.md`, `IMPLEMENTATION_PLAN.md`, `docs/` and `openspec/`.

## Setup

Requires Node 22.18 (`.nvmrc`), Docker, and pnpm via Corepack (`corepack enable`).

```sh
pnpm install --frozen-lockfile
pnpm build && pnpm test                 # no backend or secrets needed
pnpm exec supabase start && pnpm exec supabase db reset
pnpm db:types:check && pnpm db:test && pnpm test:integration
pnpm exec playwright install chromium   # from apps/web: pnpm --filter @smart-wardrobe/web exec playwright install chromium
pnpm test:e2e                           # seeded smoke test against the LOCAL stack only
```

`scripts/local-env.mjs` injects local `VITE_SUPABASE_*` values and refuses non-local URLs. Never commit real keys; see `.env.example`.
`prototypes/mobile-editor` is the archived phase 0 harness, outside the workspace.
