# Implementation evidence

Branch `worktree-phase0-editor-harness`. Phase 0 closed on iPhone evidence; Android and other gaps carried forward (see Decision).

| Phase / change               | Commit           | Checks and observed results                           | Pending evidence                                                                                          | Next action                       |
| ---------------------------- | ---------------- | ----------------------------------------------------- | --------------------------------------------------------------------------------------------------------- | --------------------------------- |
| 0 / validate-mobile-editor   | 1f7f339..b403b50 | Emulated suite green; iPhone benchmark passed (below) | Android Chrome run, previous-major iOS, real-finger gestures, peak memory                                 | Archived                          |
| 1 / bootstrap-workspace      | 697c455          | See "Phase 1 evidence"                                | CI workflow never executed on GitHub; Docker-based steps only run locally                                 | Phase 2 (restrict membership)     |
| 2 / restrict-membership      | 4704f9f..94b6bae | See "Phase 2 evidence"                                | Real Google OAuth and hosted hook untested                                                                | Archived                          |
| 3 / build-app-shell          | b8e3df4..9e988a5 | See "Phase 3 evidence"                                | Non-Chromium browsers, real device                                                                        | Archived                          |
| 4 / organize-wardrobe        | 7e81a1e..ee31407 | See "Phase 4 evidence"                                | Drag reorder; physical-device pass                                                                        | Archived                          |
| 5 / process-private-images   | cc54e85..5e3dda0 | See "Phase 5 evidence"                                | Physical iPhone upload, hosted cleanup schedule and function limits                                       | Phase 6 (browse and edit clothes) |
| 6a / browse-and-edit-clothes | 14da34d..8569385 | See "Phase 6a evidence"                               | Physical iPhone browse and edit; hosted plans; usage filters and sorts (phase 8)                          |
| 6b / replace-item-image      | 0894df8..1117111 | See "Phase 6b evidence"                               | Physical iPhone replace; hosted cleanup schedule; multi-file review and suggestions (deferred)            |
| 6c / review-multiple-uploads | 78f7ff3..7a6ffc1 | See "Phase 6c evidence"                               | Physical iPhone batch run; hosted rate limit; crop UI (deferred)                                          |
| 7a / compose-outfit          | ac4d4db..6eade91 | See "Phase 7a evidence"                               | Real-finger gestures on a phone (Phase 0 carry-over); editor performance with 30 real garments on a phone |
| 7b / export-outfit           | 2c722e1..1e683dd | See "Phase 7b evidence"                               | Native share sheet on a phone; large exports on a phone                                                   |
| 8a / save-outfit-drafts      | pending          | See "Phase 8a evidence"                               | Drafts on a phone and a second real device; flaky-network behaviour on a phone                            |

## Phase 0 evidence (prototypes/mobile-editor)

Commands run from `prototypes/mobile-editor`, pnpm 10.12.1 via corepack, Node 22.18, Konva + react-konva.

- `pnpm test` (vitest): 12/12 pass. Covers byte-stable serialize round trip, rejection of duplicates / >30 layers / z gaps / non-finite / invisible, ≤1 px projected-center agreement at 390 and 1440 widths, zoom/pan inverse, drag, pinch, rotation delta, one-undo-per-gesture.
- `pnpm test:browser` (Playwright, 3 projects, 12/12 pass): chromium desktop, chromium Pixel 7 emulation, WebKit iPhone 14 emulation.
  - Portable frame: 3 layers loaded at 390x844, live resize to 1440x900, full reload, center drift ≤1 CSS px measured on Konva nodes, rotations equal, reserialized JSON byte-identical.
  - Gestures: drag; two-finger 90° rotation reverted by one undo; pointercancel restores state with no history step. Mutation check: removing the cancel restore makes the test fail.
  - Export: PNG corner alpha 0 with substantial transparent area; JPEG corner is white matte, alpha 255; export identical with guides visible vs. not; 30 layers exported at 1638x2048 (2048 on the long side).
- Emulated timings (desktop machine, NOT device evidence): 30-layer 2048 px export 2.8–5.0 s; 3-layer scripted drag p95 16.8 ms (Chromium), WebKit p95 18 ms in one run and 65 ms in another (noisy; unexplained, needs real hardware).
- Not measured: peak memory. `performance.memory` only reports JS heap (flat ~22 MiB) and says nothing about canvas/bitmap memory; WebKit exposes none. Real peak memory needs device profiling (Safari Web Inspector / Android Chrome DevTools).
- Fixtures: sample photos in ~/Downloads/My-clothes (82 PNGs) have no alpha channel, so they cannot validate transparency; generated fixtures were used. They will need background removal before they are useful wardrobe data.

## Risks / mitigations

- Interactive layers use 512 px downsampled canvases; full-res is decoded one at a time at export (design mitigation). Untested on low-memory phones.
- Renderer decision (Konva, ADR 0007) stays provisional until task 2.2 device data exists. No ADR change made.
- pnpm is not globally installed here; corepack is used. Phase 1 should pin `packageManager`.

## Pending physical tests

iPhone (current + previous major iOS Safari) and Android Chrome: 3-layer drag frame times, 30-layer 2048 px export (completion, duration, crash), pointercancel behavior, resume. Procedure: `pnpm dev`, open on phone over LAN, tap "Run benchmark".

Run benchmark output from iPhone:

```json
{
 "device": {
  "ua": "Mozilla/5.0 (iPhone; CPU iPhone OS 27_2_1 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) CriOS/159.0.8154.57 Mobile/15E148 Safari/604.1",
  "dpr": 3,
  "viewport": [
   393,
   671
  ],
  "deviceMemoryGiB": null,
  "cores": 4
 },
 "drag": {
  "samples": 120,
  "p50Ms": 17,
  "p95Ms": 17,
  "maxMs": 23,
  "target": "p95 <= 33 ms"
 },
 "export30x2048": {
  "stats": {
   "width": 1638,
   "height": 2048,
   "layers": 30,
   "durationMs": 564,
   "bytes": 618897,
   "type": "image/png",
   "heapMiBBefore": null,
   "heapMiBPeak": null,
   "ok": true
  },
  "alpha": {
   "width": 1638,
   "height": 2048,
   "transparentRatio": 0.32337007068452384,
   "corner": [
    0,
    0,
    0,
    0
   ],
   "center": [
    210,
    45,
    86,
    255
   ]
  }
}
```

## Decision (task 2.3)

iPhone (iOS 27.2.1, Chrome for iOS = WebKit, 393x671 @3x, 4 cores): scripted 3-layer drag p50 17 ms / p95 17 ms / max 23 ms (target p95 ≤33 ms); 30-layer 2048 px (1638x2048) PNG export succeeded in 564 ms, alpha preserved (corner alpha 0, 32% transparent). No crash. **Keep Konva (ADR 0007 unchanged).**
Caveats, not claimed as proven: only one device; browser was Chrome iOS, not Safari; the drag is synthetic pointer events, not a real finger; peak memory not measured; Android Chrome and previous-major iOS not run (task 2.2 asked for Android; closed by the owner on iPhone data alone). Re-run on Android before phase 7 (composer) relies on it.

## Phase 1 evidence (bootstrap-workspace)

Toolchain: Node 22.18, pnpm 10.12.1 (corepack, `packageManager` pinned), TypeScript ~5.9, Turborepo 2.11.17, Supabase CLI 3.8.0, OpenSpec 2.4.2, all pinned in `pnpm-lock.yaml`.

- `pnpm spec:validate` 13/13; `format:check`, `lint`, `typecheck` (5 packages), `build` all green.
- `pnpm test:coverage`: domain 7, outfit-editor 11, database 4, config 6, web 2 tests pass. Branch coverage domain 100%, outfit-editor 100% (90% threshold enforced per TESTING.md). Not enforced yet: database branches 62% and web statements 79% (thin adapters; below the 80% overall target).
- Local Supabase (Docker): `supabase db reset` run twice, both succeeded; `db:types:check` shows committed types match regenerated; `supabase test db` 6/6 pgTAP; `test:integration` 3/3 against real REST (anon read, anon insert denied 42501, anon update affects 0 rows).
- Seeded e2e smoke (Playwright Chromium, local stack): app shell shows `Backend schema: phase-1-baseline`. `local-env.mjs` refuses non-local URLs.
- Boundaries: 6 tests prove lint rejects Supabase/React in domain, Supabase/database imports in components, feature-internal imports, and privileged key names in client code. A first version failed one test because flat-config blocks overrode each other; fixed with disjoint blocks.
- Clean clone: cloned the commit into a temp dir, `pnpm install --frozen-lockfile`, `build`, `test`, `lint`, `spec:validate` all pass without any env vars.
- Moved from prototype: pure placement schema/validation/serializer/draw math (`packages/domain`), view transform, gestures, history (`packages/outfit-editor`). The Konva renderer stays in the prototype until phase 7. Deferred packages: `ui` (phase 3), `image-processing` (phase 5).

## Risks / not verified

- `.github/workflows/ci.yml` has not run on GitHub; it mirrors the local commands and was only reviewed.
- The prototype directory is still in the repo (outside workspace and lint) and should be deleted once phase 7 supersedes it.
- Supabase CLI 3.8 warns that fixed local ports collide across projects; config.jsonc keeps defaults, project_id set to `smart-wardrobe`.
- Local shells need `corepack enable` so Turborepo can find `pnpm`.

## Phase 2 evidence (restrict-membership)

- Migration `20261228000000_membership.sql`: allowlist, invitations, memberships (role+status), profiles, user_settings, quota_defaults, user_quotas, usage, audit_events; RLS enabled and explicit grants on all; helpers in non-exposed `private` schema; `activate`, `create_invitation`, `revoke_invitation` as pinned SECURITY DEFINER functions; `before_user_created` Auth hook enabled in local config; trigger deleting sessions when a membership leaves `active`.
- pgTAP: 3 files / 67 assertions pass, repeatable after integration runs. Principals covered: anonymous, pending (unlisted, unverified), active user, admin, suspended. Includes: unlisted and bad/expired/revoked/other-email tokens denied; no provisioning for denied identities; self-promotion, allowlist edits, quota raises, email change and digest reads denied; admin cannot read others' profiles or settings but reads aggregates; suspension removes sessions and private reads.
- Integration over real Auth + REST (10 tests): unlisted sign-up rejected by the hook (no auth.users row); allowlisted sign-up activates once; REST self-promotion returns 42501; peers isolated; 6 parallel redemptions on one session yield one membership/profile/settings/quota/usage/audit row and one consumed invitation; another identity with a stolen token gets nothing; suspension blocks reads and refresh.
- Mutation check: removing the advisory lock did NOT fail the first parallel test (calls rarely overlap), so a deterministic race test with two held-open transactions was added. It fails with the lock removed and passes restored.
- Full pipeline green: spec validate 14/14, format, lint, typecheck, unit coverage, types check, pgTAP, integration, build, e2e smoke.

## Risks / not verified

- Real Google OAuth, hosted hook registration and hosted Auth settings (Google-only) are not exercised locally; a manual round trip is needed before release.
- Verified email is checked via `email_confirmed_at`; Google-only enforcement is a deployment setting.
- Session deletion relies on GoTrue's `auth.sessions` shape (CLI 3.8); re-run the suspension tests on CLI upgrades.
- Client-side cache clearing on identity change, and sign-in UI, are phase 3. Category seeding joins `activate` in phase 4.
- Admin role changes and suspension UI do not exist yet; suspension is exercised via SQL.

## Phase 3 evidence (build-app-shell)

- New `packages/ui` (Tailwind v4 tokens from the design system, light/dark, Radix Dialog, 44 px Button, theme helper). `apps/web` now has TanStack Router routes (Clothes with `?item=` dialog, Outfits, Collections, Profile), i18next en/uk/fr, Google sign-in, invitation carry-through, activation states (denied, suspended, error) and a Profile screen persisting names and display preferences.
- Migration `20261229000000_settings_ranges.sql` fixes a phase 2 mismatch: columns phone 2-4 (default 2), tablet 3-6 (5), desktop 4-10 (6), batch 25/50/100. pgTAP now 73 assertions, all pass.
- Unit: 18 web tests (locale detection and key parity incl. Ukrainian plurals, invitation token handling, grid breakpoints, AuthGate states), 13 database, 2 ui; all pass.
- E2E against the local stack (15 tests, Chromium): signed-out sees nothing private; unlisted identity sees only the pending screen; four labeled tabs; Collections empty with no controls; language/theme/names persist across reload; sign-out then a different user shows none of the previous settings and no leftover session in storage; at 320 px every English, Ukrainian and French tab label fits inside its tab and tabs are at least 44 px tall (mutating font size to 19 px fails these); with a 60-card grid, opening card 30 then browser Back closes the dialog, refocuses the card, keeps scroll position and all 60 cards; Escape and Close refocus the card; a deep link to a missing item shows a not-found dialog and Escape stays in the app; per-device column preference applies by viewport. Three 320 px per-language screenshot baselines were generated.
- Production safety: `vite build` aborts if VITE_TEST_LOGIN or VITE_SHELL_FIXTURES is set; verified.
- Mistakes caught on the way: `role="alert"` on a heading hid it from heading queries (removed); a deep-link test raced sign-in (fixed); Testing Library cleanup needed explicit setup.

## Risks / not verified

- Google OAuth redirect, hosted settings and the real consent flow are untested; only the local password test login ran.
- Only Chromium was exercised for the shell, no physical iPhone/Android check, no Safari or Firefox pass. The 320 px label check is a layout measurement, not a screen-reader or zoom audit; a full accessibility pass is phase 13.
- Screenshot baselines are macOS-rendered and skipped when CI is set; Linux baselines still need to be generated. Tolerance is 0.2% of pixels, so small text changes may not fail them; the geometry assertions are the real guard.
- Web unit coverage is only 19% of statements (hooks and screens are covered by e2e, not unit tests), below the 80% target in docs/TESTING.md and not enforced yet.
- Dialog is read-only on synthetic fixtures; no Edit action, real garment data or loading/offline states beyond the auth states exist yet.

## Phase 4 evidence (organize-wardrobe)

- Migration `20261230000000_taxonomy.sql`: categories, subcategories, minimal `clothing_items`, tags, locations, colors; owner-bound composite FKs (`(owner,category_id)` plus `(owner,category_id,subcategory_id)`); normalized unique names; RLS and explicit grants; seeding via AFTER INSERT trigger on memberships guarded by `taxonomy_seeded_at` (backfill for existing members); `reorder_*`, `delete_category`, `delete_subcategory` (SECURITY DEFINER, active-member check, one advisory lock per owner) and `taxonomy_item_counts`. No client DELETE on taxonomy tables.
- pgTAP: 4 files, 136 assertions pass, repeatable. New file covers: 10 parents / 41 children, dense ranks, seed once (removed default not restored by replay or direct seed), isolation (A vs B, anonymous, pending), no client write to seed key, rank or items, sibling-name rules (case, whitespace, same name under another parent), reorder (valid, partial, unknown, duplicate, foreign ids), item ownership FKs (foreign category, child of another parent, missing category), removal rules (no destination fails with nothing moved, invalid destinations, destination child must match its parent, active and archived items move together and keep archive state, revision bump, parent-only placement, empty removal).
- Mutation check: making the move skip archived items fails the suite (tests and the FK both fire); restored it passes.
- Integration over real Auth + REST: 18 tests (seed once with counts, isolation, create/rename/duplicate, reorder and stale reorder, removal with and without destination, cross-owner rename affects zero rows, dictionaries per kind with normalized uniqueness, isolation and hex validation).
- UI under Profile: `/profile/categories` (add, rename, reset to translated default, up/down buttons with aria-live announcement, remove with destination dialog showing item counts) and `/profile/dictionaries` (tags, locations, colors). 51 default names translated into en/uk/fr in locale files only (ADR 0011).
- E2E (25 tests total, 10 new): seeded names and children, custom names survive a language switch while defaults translate and reset restores the default, duplicate and translated-default clashes refused, reorder persists with keyboard activation and edge buttons disabled, empty removal never reseeds after sign-out/in, populated removal requires a destination and moves active and archived items to Bottoms/Jeans (verified in the database), child removal to parent-only, dictionary add/duplicate/rename/hex/delete, and 320 px uk and fr screens with no horizontal overflow and all controls at least 44 px.
- Pipeline green: spec validate 14/14, format, lint, typecheck, unit coverage (ui/domain/outfit-editor at 100% branches, database 24 tests), types check, pgTAP, integration, build, e2e.
- Boundary rule caught a real violation: components may not even import types from the database package, so types are re-exported by hook modules.
- Test mistakes found and fixed: fixtures inserted before first activation seeded anything, sign-in races, ambiguous selectors, and a visual test selector broken by new nav elements.

## Risks / not verified

- Drag-and-drop reordering is deferred; only move buttons exist (spec asks for both).
- A custom name clashing with a _translated default_ in another language is only blocked by the UI in the active language; SQL cannot see translations. A second language could therefore hold a custom name equal to another language's default for the same sibling.
- Clients cannot create or edit items yet, so moves are proven through SQL fixtures. The "Edit tag in use" lifecycle and join tables arrive in phase 6; deleting a dictionary entry now has no dependents to protect.
- Concurrent edits from two sessions are guarded by the stale-order check for reorder only; renames are last-write-wins.
- Chromium only; no physical device or screen-reader pass; web unit coverage is 14% of statements (hooks and screens are covered by e2e, not unit tests; falling as UI grows, so it needs a plan before phase 6).

## Phase 5 evidence (process-private-images)

- **Spikes first.** `supabase functions serve` runs Edge Functions locally with real user JWTs. In Playwright WebKit, `canvas.toBlob('image/webp')` returns a PNG (`image/png`, `\x89PNG`), so the client encodes with WASM libwebp (`@jsquash/webp`, Apache-2.0) in a Worker. The server independently parses the WebP header and rejects anything else.
- **Migration `20261231000000_private_images.sql`:** `global_capacity` singleton (4000 items, 800 MiB of the 1 GiB free tier), `image_assets`, `reservations`, `clothing_items.image_id` with an owner-bound FK, private `wardrobe` bucket (WebP only, 500 KiB limit, no client write policy, owner-prefix and active-member read policy). `reserve_upload`, `finalize_upload`, `claim_expired_reservations`, `release_reservation` are executable by `service_role` only (an owner calling them gets 42501, tested).
- **Handler order:** JWT identity, body cap, WebP header parse (RIFF length, VP8/VP8L/VP8X, dimensions, alpha, no animation), reserve (global lock then owner lock; item, byte, global and rate checks including active reservations; deterministic owner-prefixed keys persisted first), write without upsert (a retry accepts an existing object only if its size matches), verify sizes through the Storage API, finalize (asset, item, counters and reservation state in one transaction; replay returns the existing result).
- **Cleanup:** `cleanup-reservations` claims expired reservations with `SKIP LOCKED` and a lease, deletes through the Storage API, confirms absence, and only then releases capacity. Expiry alone frees nothing.
- **pgTAP:** 5 files, 73 new assertions (grants, fail-closed refusal of a membership without usage or quota rows, reserve limits including reservations, replay, refusals leave no row, global ceiling, finalize atomicity and replay, expiry, claim leasing, release idempotence, reduced limits keep content, RLS on assets, bucket policies incl. suspended owner). Mutation check: dropping `reserved_*` from the limit checks fails 10 of 73 assertions.
- **Crash matrix (real database, fault-injecting store):** crash after reserve, partial write (main stored, thumbnail fails), both written then finalize lost, atomic rejected finalize (foreign category), replay after commit, lost reserve response, abandoned upload then cleanup then retry succeeds, cleanup crash (stays `cleaning`, charged until lease expires), cleanup that lies about deletion. Each converges with no double charge.
- **Acceptance, two uploads race for one slot:** with the winner holding the reservation lock inside an open transaction the second upload is verified blocked, then fails `item_limit` with zero storage writes; the winner completes; one item. A simultaneous pair commits exactly one (and a byte-limit variant). Mutation check on the integration suite: 4 tests fail.
- **HTTP tests against the real Deno functions:** success with private read-back, another member denied, replay, 401 for missing, malformed and anon-key tokens, bad payloads (PNG, truncated, oversize dimensions, missing part, foreign category) reserve nothing, 413 over cap, 409 with reason, direct bucket write and direct RPC refused, cleanup requires the service key and removes staged objects.
- **Function budget (local runtime):** a maximum payload (500 KiB + 100 KiB) completes in 48 ms. Hosted limits (about 2 s CPU, 256 MB) are not yet measured on a hosted project.
- **Client:** `packages/image-processing` (pixel ops, WASM WebP, worker): 28 tests, 98% branches; contract test proves client output is accepted by the server parser with alpha preserved. Opaque warning is based on the chosen file, not the trimmed result.
- **E2E (18 new: 9 tests in Chromium and WebKit):** the page's `fetch` calls are recorded, showing exactly two `image/webp` parts (RIFF/WEBP heads) and no other file leaves the page; trim and rotation change stored geometry; opaque JPEG warning plus EXIF orientation applied (portrait result); oversize (21 MiB) and undecodable files show recoverable errors with no request and no reservation; a dropped connection retries into exactly one item; a new upload shows up in the category counts and the remove dialog without a reload (mutation check: without the cache invalidation the count stays `Tops(0)`); capacity refusal leaves no object; duplicate-source hint; category required; 320 px French layout with 44 px targets. The 25 existing e2e tests still pass (43 total).
- Fixtures are generated at test time. The photographs in ~/Downloads/My-clothes were not used or committed (they are also opaque, see Phase 0).
- Fixes after review: `reserve_upload`/`finalize_upload` now fail closed when usage or quota rows are missing (a NULL comparison would otherwise have waved the request through); a replayed operation key with a different payload stages nothing (`operation_conflict`); uploads invalidate the taxonomy cache so Phase 4 counts and the remove dialog are not stale for 30 s.
- Fixes found by tests: WebKit's desktop Safari ignores `min-height` on native selects (global select style added); parser errors returned 400 instead of 422 (caught by the HTTP test).

## Risks / not verified

- **Hosted scheduling is a deploy step, not configured:** `cleanup-reservations` must be invoked on a schedule (for example every 10 minutes through a Supabase scheduled invocation or `pg_cron` with `pg_net`, sending the service key). Until then abandoned reservations keep capacity charged. Deploy the functions with `supabase functions deploy` and keep `verify_jwt = false` as in `supabase/config.jsonc`.
- WebKit was verified through Playwright (desktop Safari build), **not a physical iPhone**. Safari on a real device, memory pressure on very large photos, and HEIC (not accepted) are untested.
- Not delivered: multi-file review with per-row overrides, crop rectangle UI (the crop operation exists and is tested), replacement of an image (phase 6), old-key cleanup jobs (phase 9), admin reconciliation of storage inventory (phase 12). The reduced-limits rule for non-positive deltas has no caller until replacement exists.
- Hosted free-plan function limits and real Storage behavior (for example list consistency) were not measured.
- Usage counters ignore items inserted by Phase 4 SQL fixtures; reconciliation arrives with the admin phase.
- Web unit coverage is 11% of statements (screens and hooks are covered by e2e). It needs a plan before phase 6.
- CI still has never executed on GitHub. It now installs WebKit and relies on the test setup to start `supabase functions serve`.

## Pending physical tests (phase 5, iPhone Safari)

1. Open `/clothes/new`. Choose a photo from the camera roll (iOS should supply JPEG because the picker is limited to PNG, WebP and JPEG). Check the preview is upright and the opaque-photo warning appears.
2. Choose a large, detailed photo. Record seconds from choosing to preview, and from tapping Upload to "Item added". The encoder may try several quality levels and sizes; this has only been timed on desktop.
3. Rotate, flip, and (with a transparent PNG from Files) trim; confirm the preview follows each change.
4. Turn on airplane mode right after tapping Upload, wait for the error, turn it off, tap Upload again. Exactly one item must result (check Profile, Categories counts).
5. Optional stress: upload 20 images in a row and note memory warnings or reloads.

## Phase 6a evidence (browse-and-edit-clothes)

What now works, on the local stack:

- Garment attributes (size, brand, location, seasons, notes, favorite, tags, colors as custom or common palette), an `updated_at`/`revision` trigger on every write path, per-sort partial indexes, and the policies that `list_items` reads per row (`clothing_items`, `clothing_tags`, `clothing_colors`, `image_assets`, `tags`) evaluate their identity and membership helpers once per statement as `(select ...)`; older policies on tables it does not read were left as they were.
- `list_items` (security invoker): OR within a filter group, AND between groups; search escapes `%`, `_` and `\` and covers name, brand, notes and tag labels; four sorts; keyset cursor with the sort key as text plus the id, fetching `limit + 1`. `update_item` is revision-checked and transactional with its tag and color joins. `bulk_update` locks rows first and rejects the whole request when any id is foreign, missing or deleted.
- The Clothes grid reads real items with cached thumbnails, load more, filters, sort, archive view, read-only detail dialog, explicit edit screen, favorites and multi-select bulk actions. Filters, loaded batches (cache never expires within the session), selection and scroll are kept while navigating and wiped on sign-out. The phase 3 sample fixtures are gone and their tests now run on seeded real items.

Evidence (all observed in this session):

| Check                                                                                                              | Result                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                        |
| ------------------------------------------------------------------------------------------------------------------ | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| pgTAP `clothes.test.sql`                                                                                           | 65 assertions pass. Mutation (drop the id from the cursor comparison) fails the 4 walk tests.                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                 |
| Integration, 150 items per sort with deliberate created-time ties                                                  | Walking pages of 7, 25 and 100 equals one full query for all four sorts; filtered walk, archive, foreign id and stale edit also pass (9 tests). The same mutation fails 5 of them.                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                            |
| Query plans (local; `EXPLAIN ANALYZE` of the inner SELECT of `list_items` as an authenticated member, 25-row page) | 150 items: `Index Only Scan` on `clothing_items_created_idx`, 0.05 ms first page and 0.04 ms cursor page. 1,000 items: same index, 0.06 ms and 0.04 ms. The test asserts an index node and no sequential scan at 1,000 items. The planner chose the owner index at 150 items when run alone, so the exact index is not asserted. The per-item tag and color sub-selects run on the 26 returned rows only. Hosted plans not measured.                                                                                                                                                                                                                                                                                                          |
| Unit                                                                                                               | database 79 (+ 53 integration across 7 files, all passing), image-processing 28, ui 2, domain 7, outfit-editor 11, web 41 (pure filter, selection, edit-diff, session-store, image-cache and limiter modules), config 9. Web line coverage 18% (was 11%).                                                                                                                                                                                                                                                                                                                                                                                                                                                                                     |
| E2E (Chromium and WebKit)                                                                                          | 24 clothes tests: acceptance from 150 items (filter, load all, select, leave so the grid unmounts, return with the same filter, batches, selection and scroll), rapid filter changes with a held-back slow response, tie-heavy sort walks, dialog Back/Escape/focus, deep links, columns, edit with a stale save and reload, bulk add and remove tag, archive and restore, bulk with a deleted item, identity hygiene. Final full suite: 63 of 63 (the one earlier failure was a race in my test, search pause vs select). Thumbnails are asserted to decode (`naturalWidth > 0`) in the grid and the detail. Mutations: dropping `filters` from the query key, removing scroll restore and removing the session reset each fail their tests. |

Found while building (fixed): Tailwind generated no classes used only inside `packages/ui`, so the shared Dialog had no `top` offset and tall dialogs overflowed; `tokens.css` now declares the package as a source. A dialog that opened with an empty item id issued an invalid request and delayed cache refreshes with retries; item reads now require a UUID.

## Risks / not verified (phase 6a)

- No physical iPhone browse or edit run, and no Android.
- Query plans were measured on the local stack only.
- The used/unused filter, most/least-used sorts and linked outfit previews are deferred to phase 8 (they need published outfits); no fake zero count is shown.
- Seeded items share one image asset and bypass `upload-image`; global capacity counters are not adjusted by the seed helper.
- Unnamed items sort before named ones ascending. Deleting a tag removes it from items without a warning (later change).
- Image replacement, multi-file review and tag or brand suggestions are the next change (`replace-and-review-images`).

## Phase 6b evidence (replace-item-image)

What now works, on the local stack: an item's image can be replaced from the edit screen. The item keeps its id and fields; the same `upload-image` handler (validate, reserve, stage under immutable keys, verify, finalize) takes an optional item id. `reserve_replacement` reserves no item, charges the owner new minus old bytes at commit (negative allowed), checks the global ceiling on the full new size and records the item's current asset; `finalize_replacement` conflicts if the item's image changed meanwhile. The old asset becomes `pending_delete`; the personal charge drops at once, global stored bytes drop only after the cleanup function has deleted the old objects through the Storage API and confirmed they are gone.

| Check                                                             | Result                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                               |
| ----------------------------------------------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| pgTAP `replace_image.test.sql`                                    | 46 assertions pass: item id unchanged, no second item, revision bumped once, byte accounting (personal now, global after confirmed deletion), replay no-op, same key for another item refused, smaller replacement succeeds over the limit while a larger one is refused, a full global ceiling refuses even a smaller one, loser of a race conflicts and changes nothing, abandoned replacement released by the existing cleanup, foreign and unknown items, and a replacement's operation key can neither be replayed with `reserve_upload` nor committed with `finalize_upload` (found in review: it would have skipped the item limit and mis-charged bytes; the Phase 5 functions are re-created with the guard in the 6b migration). Mutations (skip the global ceiling check; drop the conflict guard; drop the finalize_upload guard) each fail their tests. |
| Integration against the real Deno functions and Storage (6 tests) | Replace keeps the id and serves the new image; both versions coexist until cleanup, then the old objects are gone and global bytes fall by the old size; replay and operation-key reuse; over-limit shrink succeeds and growth returns `byte_limit`; foreign, unknown and malformed ids; a true two-way race (one winner, loser conflicts, its staged capacity freed by expiry cleanup, and the loser's key refused as a new upload); cleanup crash and a lying Storage delete both keep global capacity charged until confirmed. Mutations: skipping the post-delete confirmation, and not charging the personal difference, fail their tests.                                                                                                                                                                                                                      |
| Full database integration suite                                   | 59 tests in 8 files, all passing.                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                    |
| Unit                                                              | database 85, web 41, image-processing 28, ui 2, domain 7, outfit-editor 11, config 9.                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                |
| E2E                                                               | 67 of 67 across Chromium and WebKit: replacing keeps the item id, charges the new size, leaves both versions until cleanup, then one; saving other fields right after replacing is not stale; the grid shows the new image; a larger replacement at the byte limit shows the storage-limit reason and changes nothing. Mutation (not adopting the swap's revision) fails the save test.                                                                                                                                                                                                                                                                                                                                                                                                                                                                              |

The one `db:test` FAIL seen during 6b was reproduced in 7a and explained: `images.test.sql` asserted that `claim_expired_reservations()` returns exactly one row across the whole table, so an expired reservation stranded in the shared local database by an earlier e2e or integration run (a race loser, for example) made it fail. Both reservation tests now set other owners' open reservations aside inside their rolled-back transaction. Verified by stranding a reservation: the old tests fail with `cleanup claims the expired reservation`, the new ones pass.

## Risks / not verified (phase 6b)

- No physical iPhone replacement run; hosted function limits, cleanup schedule and timings not measured.
- A conflicted replacement leaves its staged objects until the 15-minute expiry cleanup.
- Seeded e2e items for browsing share one asset; real flows never do, and replacing such an item would try to delete a shared asset. Replacement tests use items created through the real upload.
- Multi-file review, duplicate checks across a batch and tag and brand suggestions are the next change (`review-multiple-uploads`); the crop UI is not built.
- Linked outfit previews, used/unused filter and usage sorts wait for outfits.

## Phase 6c evidence (review-multiple-uploads)

What now works, on the local stack: `/clothes/review` takes up to 60 photos. Files are decoded and encoded one at a time in the worker, flagged as exact duplicates of an image the owner already has or of an earlier file in the batch (flag only; Skip is one tap), given a batch category with per-row category, subcategory and name overrides, and uploaded one at a time through the existing handler. A rate-limited row pauses with a visible countdown (15, 30, 60 s, at most five tries) and retries with the same operation key. A reached item, byte or global limit stops the batch and leaves unsent files ready. An unreadable file fails on its own row and never reserves capacity. Suggestions come from `suggest_for_category` (security invoker, so only the caller's own garments): the most used tags and brands in the chosen category as one-tap chips, saved with the revision-checked edit right after creation (the row says so if that second step fails).

| Check                        | Result                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                               |
| ---------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| pgTAP `suggestions.test.sql` | 9 assertions: ranking by use inside the category, archived and other-category items ignored, per-kind limit, other owners see nothing of it, anonymous refused, SECURITY INVOKER.                                                                                                                                                                                                                                                                                                                                                                                    |
| Unit                         | review-queue 10 (duplicates, uploadable rows, backoff and give-up, which errors stop a batch, summary, retry keeps the key); suggestions client 2. Totals: database 87, web 51.                                                                                                                                                                                                                                                                                                                                                                                      |
| E2E                          | 77 of 77 on Chromium and WebKit (full suite, re-run after the last change). Five new tests: duplicates flagged and skipped rows never sent with independent row edits; unreadable file fails alone without a reservation; suggestions shown from own data only (another member's brand never appears) and saved on the item; 30 filler reservations make the batch pause, then (with the window freed and the page clock advanced) both files become exactly two items; a reached item limit stops the batch with finished rows kept and the unsent row still ready. |
| Mutations                    | A rate-limited row failing instead of pausing fails the rate e2e; dropping the in-batch duplicate flag fails two unit tests; removing the `break` after a limit stops lets a third file fail too (summary `2 failed` instead of `1 failed`) and fails the limit e2e. Minting a new operation key on retry was also applied and the rate e2e still passed: a `rate_limited` answer comes before any reservation exists, so that mutation changes nothing observable there. The replay guarantee itself rests on the existing upload integration tests.                |
| Other                        | format, lint (0 warnings), typecheck, full integration (59), pgTAP, db:types:check, spec:validate and production build pass.                                                                                                                                                                                                                                                                                                                                                                                                                                         |

## Risks / not verified (phase 6c)

- No physical iPhone batch run (memory with 60 decoded photos is unmeasured on a phone). The cap of 60 is a guess to be checked on the device.
- Hosted rate limit and timings unmeasured; the pause countdown uses real time and is tested with a fake page clock.
- Tags and brand are a second request; a crash in between leaves an item without them (the row reports the failure when it is observable).
- Leaving the screen discards unfinished rows; there is no draft persistence.
- Crop UI, outfit-based suggestions and used/unused filters are not built.

## Phase 7a evidence (compose-outfit)

What now works, on the local stack: `/outfits/new` (a link from Outfits) opens the editor. It has a garment picker (active garments only, searchable, paged), a Konva stage ported from the prototype and generalized to per-ratio frames, a layers panel (top first, each layer a button), guides, history and accessible controls. Nothing is saved: leaving the page discards the composition (drafts are Phase 8), and the screen says so.

- Gestures: one finger on a layer drags it (snapping to the frame's center and edges and to other layers within 6 screen px, with guide lines), two fingers on a layer pinch and rotate it, one finger on empty canvas pans, two fingers zoom about their midpoint, a tap on empty canvas deselects, wheel zooms. Arbitration is pure: the first finger decides, later fingers join. Cancel restores the layer and records no history step.
- Controls and keys for every action: rotate 15° either way, larger and smaller, flip, remove, move, bring to front or back and one step, undo, redo, zoom in, out, fit. Arrow keys nudge (Shift for larger steps), `[` and `]` rotate, `+` and `-` resize, Delete removes, Ctrl or Cmd+Z undoes, with Shift or Y redoes, Escape deselects. Every discrete action and every gesture is exactly one undo step.
- Picker: a placed garment shows "Placed" and tapping it selects its layer instead of adding one; at 30 layers the picker says so and disables the rest. Archived garments are not listed (`list_items` excludes them unless asked).
- Asset size comes from the decoded main image (no migration); the stage draws a 512 px preview, as the Phase 0 iPhone benchmark did. The editor is loaded lazily: the main bundle stays at 576 KB and the editor chunk is 344 KB. The `window.__editor` test hook exists only when `import.meta.env.DEV` and is absent from the production bundle (grepped `dist`: 0 matches).

| Check                         | Result                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                  |
| ----------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Domain and outfit-editor unit | domain 15, outfit-editor 26; branch coverage 100% and 98.2% (gate 90%). New pure code: ratio frames and `setRatio` (centers kept, no stretch, no layer larger than the frame), background validation, layer removal and reordering (contiguous stacking), flip, rotate, bounded resize, nudge, guides and snapping, zoom and pan bounds, gesture arbitration.                                                                                                                                                                                                                                                                                                                                                                                                           |
| E2E                           | 9 editor tests on Chromium (WebKit was added to the project in 7b, where it found the shortcut-focus bug, now fixed), full suite 86 of 86. Three garments through the real upload path; undo of a rotation by control and by a synthetic two-finger quarter turn reverts in one step with nothing left behind; a cancelled gesture records no step; tapping a placed garment on a touch context selects it (no duplicate); keys; stacking order; pan, zoom and tap-deselect leave layers untouched; snapping guide appears and the layer lands exactly on the center line; 30-layer limit; normalized centers, rotation and stacking order unchanged (centers within 0.001 of the frame) after the viewport changes from 390x844 to 1440x900 while the frame stays 4:5. |
| Mutations                     | History entry per frame instead of per gesture, picking a placed garment adding a duplicate and tap not deselecting each fail their e2e. Disabling the snap (guide still shown) failed nothing until the test also asserted the landing position; with that assertion it fails.                                                                                                                                                                                                                                                                                                                                                                                                                                                                                         |
| Other                         | format, lint (0 warnings), typecheck, build, pgTAP, `spec:validate` pass.                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                               |

## Risks / not verified (phase 7a)

- Multi-touch is exercised with synthetic pointer events only. Real-finger gestures, pinch feel and the interaction of the browser's own gestures with `touch-action: none` on a phone are still the Phase 0 carry-over.
- Editor performance with 30 real garments and 512 px previews was measured in Phase 0 on an iPhone for the prototype, not for this screen on a device.
- The viewport parity check compares normalized centers, rotation and order read from the Konva nodes after a resize; it does not compare pixels or sizes.
- No drafts, autosave or publishing (Phase 8). Leaving the editor loses the composition.

## Phase 7b evidence (export-outfit)

What now works, on the local stack: the editor offers the frame ratios 4:5, 1:1 and 5:4 and a white, transparent or custom `#RRGGBB` background (independent of the theme; transparent shows a checkerboard on the stage only). Changing the ratio keeps layer centers and drawn sizes and scales a box down only if it would outgrow the new frame. Export is two steps: Prepare PNG or Prepare JPEG (garments are decoded full size one at a time and drawn onto a 2048 px canvas), then Share, or Download when native file sharing is unavailable. A refused share falls back to a download; dismissing the share sheet does nothing. A prepared image is discarded as soon as the composition changes.

| Check          | Result                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                       |
| -------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Unit           | export parameters (background wins over the JPEG matte, per-ratio sizes) and share outcomes (shared, cancelled, downloaded, every fallback); web 58. Domain ratio and background rules were added with 7a.                                                                                                                                                                                                                                                                                                                                                                                                                                                                   |
| E2E            | 16 export tests on Chromium and WebKit, full suite 111 of 111. Decoded pixels of real downloads: transparent PNG has alpha 0 in the corner and an opaque garment; transparent JPEG gets a white matte; a custom background is exact in PNG and within JPEG tolerance, and is never replaced by the matte; every ratio exports 1638x2048, 2048x2048 or 2048x1638 and layers keep their normalized positions; an export made while guides are on screen is byte-identical to one made after the gesture; stale and empty states; stubbed `navigator.share` receives the prepared `outfit.jpg`; a `NotAllowedError` downloads; an `AbortError` does nothing and shows no error. |
| Mutations      | Painting the JPEG matte over a set background fails the background e2e and a unit test; removing the share fallback fails the refused-share e2e and a unit test.                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                             |
| Found by tests | Choosing "Custom color" from white set white again, so the mode snapped back and the picker never appeared (fixed: custom starts from a visible default). On WebKit a click does not focus a button, so editor shortcuts that listened inside the editor never fired (fixed: they listen on the document).                                                                                                                                                                                                                                                                                                                                                                   |

## Risks / not verified (phase 7b)

- The native share sheet was never opened: sharing is tested with a stub, and the iOS activation rule is handled by design (export first, share from a fresh click) but not observed on a phone.
- Export of 30 real garments at 2048 px on a phone was only benchmarked for the Phase 0 prototype (564 ms on the iPhone), not for this screen.
- The export is verified through decoded pixels of the browser's own encoder; JPEG quality is fixed at 0.92 and file sizes were not budgeted.
- A very light custom background gives no visible frame in the editor beyond the thin outline.

## Phase 8a evidence (save-outfit-drafts)

What now works, on the local stack: outfits, versions, placement rows and tags are stored relationally (ADR 0007, 0008) with composite owner keys and select-only row level security. `save_draft` takes the revision the client last saw and a per-save operation key: a replay returns the first answer, a stale revision is `stale`, an unknown outfit with a non-zero revision is `not_found` (a draft deleted elsewhere is never recreated). Rules are enforced in the transaction: 1 to 30 layers, one per garment, contiguous stacking, centers in frame, positive sizes, ratio and background formats, own garments and tags only, newly placed garments active (an archived garment is kept only if the outfit already had it). Editing a published outfit writes only a draft. The editor autosaves after a 0.8 s pause, one request at a time, keeps unsent edits dirty, retries the same operation, and on conflict or deletion offers "reload the saved version" or "save mine as a copy". The Outfits screen has Published and Drafts views with keyset paging; `/outfits/$id/edit` reopens work.

| Check       | Result                                                                                                                                                                                                                                                                                                                                                                                           |
| ----------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| pgTAP       | 62 assertions in `outfits.test.sql` (replay, stale, deleted draft, every rule, archived retention, published byte-identical after a draft save, paging with timestamp ties, ownership, grants, limit, discard, delete); whole suite PASS.                                                                                                                                                        |
| Integration | 6 tests through the real API: composition serialized byte-for-byte equal after save and load (awkward doubles), replay vs stale, two simultaneous writers (exactly one wins), late save into a deleted draft refused, paging walk equals one full query with ties, other members see nothing. Suite 65 of 65.                                                                                    |
| Unit        | `DraftSync` 11 tests (burst is one save, never two in flight, slow answers never mark newer edits stored, same operation on retry, new operation after an edit, conflict, deleted, permanent refusal then retry on a new edit, empty never sent, flush does not spin, dispose); `History.reset`. Web 69, outfit-editor 27.                                                                       |
| E2E         | 4 drafts tests on Chromium and WebKit: autosave then reopen from Drafts with the same layers and name and no extra revision; empty composition never stored; second tab saves an obsolete revision (told, nothing overwritten, nothing retried in the background; reload; save as copy leaves the original untouched); draft deleted in another tab is not recreated and can be saved as a copy. |
| Mutations   | Dropping operation replay, dropping the archived check and removing the not-found refusal each fail pgTAP; a fresh operation key on every retry, retrying after a conflict and marking newer edits as stored each fail unit tests. One guard (a second in-flight check inside `run`) is redundant with the checks in `schedule` and `flush` and was left as defence.                             |

## Risks / not verified (phase 8a)

- Only the local stack: no second physical device, no real flaky network. "Retrying" is exercised with a stub.
- A save in flight when the tab closes may be lost: the browser warns on leave and the page-hide flush is best-effort, not proven on iOS Safari.
- Draft previews are not generated yet; draft cards show title and layer count. Publication, preview upload and the "published view unchanged until republished" acceptance on two devices belong to 8b.
- The outfit limit counts rows including drafts; `usage.outfit_count` (published) is not maintained until 8b.

## Next task

Phase 8: save and publish (drafts, revision checking, atomic publication, preview generation, outfit grid, duplication and usage links). Phase 7 is complete on the local stack; pending physical checks: real-finger gestures, the native share sheet, editor and export performance with 30 real garments on a phone.
