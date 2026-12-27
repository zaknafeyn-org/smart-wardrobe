## 1. Spikes

- [x] 1.1 Edge Functions serve locally and accept authenticated bodies.
- [x] 1.2 WebKit canvas WebP encoding falls back to PNG, so a WASM encoder is required.

## 2. Backend

- [x] 2.1 Migration: global capacity, image_assets, reservations, private bucket and policies, service-only reserve, finalize, claim, release.
- [x] 2.2 pgTAP: limits, reduced limits, replay, expiry, isolation, grants, bucket policies.
- [x] 2.3 Pure WebP parser and orchestrator with injected clients; fuzz and crash-matrix tests.
- [x] 2.4 Edge Functions `upload-image` and `cleanup-reservations`; REST integration tests including race and abandoned winner.

## 3. Client

- [x] 3.1 `packages/image-processing` with WASM WebP, trim, rotate, flip, alpha, hash; boundary lint.
- [x] 3.2 Upload route and hook, opaque warning, recoverable errors, duplicate hint, en/uk/fr strings.
- [x] 3.3 E2E in Chromium and WebKit with network inspection; 320 px layout.

## 4. Close

- [x] 4.1 Full pipeline, mutation check, docs, progress, archive.

Deferred and recorded in docs/PROGRESS.md: multi-file review and per-row overrides, crop rectangle UI, image replacement, old-key cleanup, hosted cleanup scheduling.
