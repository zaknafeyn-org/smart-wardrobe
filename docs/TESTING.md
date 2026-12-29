# Verification and release

## Pipeline contract

Create root scripts during phase 1. On a clean runner use pinned Node and pnpm, Docker and a pinned Supabase CLI. Run the following in order. Implement real checks before marking a script green.

```sh
pnpm install --frozen-lockfile
pnpm exec openspec validate --all --strict --no-interactive
pnpm format:check
pnpm lint
pnpm typecheck
pnpm test:coverage
pnpm exec supabase start
pnpm exec supabase db reset
pnpm db:types:check
pnpm exec supabase test db
pnpm test:integration
pnpm build
pnpm exec playwright install --with-deps
pnpm test:e2e
```

Use Vitest and React Testing Library. Require 90% branch coverage on quota, lifecycle, transform and import rules and 80% overall application logic coverage. Exclude generated types. Use pgTAP with anonymous, pending, two owners, suspended and admin contexts. Test REST, storage, privileged RPCs and Edge Functions outside UI guards. CI must never target production. Use synthetic identities locally and a manual Google round-trip before release.

## Critical evidence

| Journey       | Required assertion                                                                                                                    |
| ------------- | ------------------------------------------------------------------------------------------------------------------------------------- |
| Admission     | Wrong email, expired, repeat, concurrent and revoked invite fail safely. First login seeds once                                       |
| Isolation     | Attempt foreign reads, writes, tag joins, storage listing and role escalation including from an admin. No leaked payloads             |
| Limits        | Race final slot and bytes, interrupt after staging and during purge, reconcile counts and physical bytes                              |
| Wardrobe      | Load 150 mixed items, combine filters, go Back, refresh preferences and verify stable paging                                          |
| Composition   | Test 1 and 30 layers, reject 31 and duplicate IDs, preserve alpha and center across rotation and viewport changes                     |
| Publication   | Two tabs, network loss and retry. Published link remains unchanged while draft edits autosave                                         |
| Lifecycle     | Archive, restore, replace tall image, remove last garment, stale impact confirmation and broken preview recovery                      |
| Transfer      | Malformed CSV, missing images, Unicode, duplicate hashes, unsafe paths, quota fail, interrupted restore and second-account round trip |
| Sharing       | Compare raw payloads for two masks, fetch after expiry, revoke, suspension and deletion. No stale render or reusable private URL      |
| Accessibility | Keyboard-only flow, screen reader dialogs, contrast, zoom, touch targets, reduced motion and long translations                        |

Use Playwright Chromium, Firefox and WebKit plus visual comparisons at 320, 390, 820 and 1440 px. Check current desktop Chrome, Safari, Firefox and Edge. Confirm current and previous major iOS Safari and Android Chrome on actual devices for gestures, install, sharing, OAuth, memory pressure and resume. Record device, OS, browser, measured frame times and export duration. Keep untested combinations visible. Suggested prototype target is p95 frame time ≤33 ms during ordinary three-layer dragging, with no crashes at 30 layers. Investigate misses before finalizing the renderer.

## Environments and releases

Use local Docker Supabase for local and CI. Preview uses mocks or isolated test credentials. Fail preview startup if it resolves to production. Commit .env.example containing public placeholders only. Use VITE_SUPABASE_URL and VITE_SUPABASE_PUBLISHABLE_KEY in the browser. Restrict elevated credentials to trusted backend and release scopes.

Use GitHub Actions on PRs, conventional commits and automated changelogs from the first usable release. Merging to `main` deploys the web app automatically ([ADR 0013](adr/0013-automatic-deployment-on-merge.md)), so the pull request checks are the release gate. For database and function changes, a manual workflow selects a tested SHA, verifies free capacity, takes an operator-controlled recoverable backup including objects, rehearses restore, applies compatible migrations, publishes functions, then promotes the web build. Verify deep-link rewrites, OAuth return paths, sharing revocation and PWA updates. On failure roll back web and functions to the previous compatible artifacts, stop risky writes and use a corrective migration. Require explicit approval for destructive restore.

Review [Supabase pricing](https://supabase.com/pricing) and [Vercel Hobby terms](https://vercel.com/docs/plans/hobby) before deployment. The planning baseline is 1 GB file storage, 500 MB database and separate 5 GB cached and uncached egress allowances. Free projects may pause after one inactive week. Document operator recovery and show a useful unavailable state. Check CI minutes, hosting and egress separately. Keep the deployment personal and noncommercial. Hundreds of accounts are a design target, not a free hosting commitment.
