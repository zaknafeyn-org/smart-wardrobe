# Implementation evidence

Branch `worktree-phase0-editor-harness`. Phase 0 harness is implemented; physical-device checks are still pending, so phase 0 is NOT closed.

| Phase / change | Commit | Checks and observed results | Pending evidence | Next action |
|---|---|---|---|---|
| 0 / validate-mobile-editor | see git log | See "Phase 0 evidence" below | iPhone + Android measurements (task 2.2), renderer decision (2.3) | Run harness on phones, then close phase 0 and start phase 1 |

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

## Next task
Run physical measurements (2.2/2.3). Independent work meanwhile: phase 1 bootstrap as a separate OpenSpec change (not started).
