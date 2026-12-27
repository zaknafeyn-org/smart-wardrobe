# Implementation evidence

Branch `worktree-phase0-editor-harness`. Phase 0 closed on iPhone evidence; Android and other gaps carried forward (see Decision).

| Phase / change             | Commit           | Checks and observed results                           | Pending evidence                                                          | Next action                   |
| -------------------------- | ---------------- | ----------------------------------------------------- | ------------------------------------------------------------------------- | ----------------------------- |
| 0 / validate-mobile-editor | 1f7f339..b403b50 | Emulated suite green; iPhone benchmark passed (below) | Android Chrome run, previous-major iOS, real-finger gestures, peak memory | Archived                      |
| 1 / bootstrap-workspace    | 697c455          | See "Phase 1 evidence"                                | CI workflow never executed on GitHub; Docker-based steps only run locally | Phase 2 (restrict membership) |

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

## Next task

Phase 2: restrict membership (profile, settings, roles, allowlist, invitations, RLS, pgTAP) as a new OpenSpec change, `restrict-membership`.
