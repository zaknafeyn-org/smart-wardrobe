# Mobile editor harness (disposable)

Phase 0 prototype for OpenSpec change `validate-mobile-editor`. Not production code; only the proven pure
modules (`src/serializer.ts`) are carried into `packages/outfit-editor` in phase 1.

```sh
corepack pnpm install
corepack pnpm fixtures        # 30 deterministic transparent PNGs (gitignored)
corepack pnpm test            # vitest: pure serializer/geometry/gesture/history
corepack pnpm test:browser    # playwright: chromium desktop, Pixel 7 + iPhone 14 EMULATION
corepack pnpm dev             # then open http://<LAN-IP>:5199 on a real phone and tap "Run benchmark"
```

"Run benchmark" prints a JSON report (device, 3-layer drag p50/p95 frame time, 30-layer 2048 px export
duration). Paste it into `docs/PROGRESS.md` for physical-device evidence. Emulated projects are not device evidence.
The user's sample photos in `~/Downloads/My-clothes` are opaque (no alpha channel) so they cannot exercise transparency;
the harness uses generated fixtures instead.
