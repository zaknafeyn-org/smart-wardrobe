## Context

The shipped cut is a flood fill from the border against a plain wall. Where it reports `unavailable` the photo is kept as is. A segmentation model could handle backdrops the colour method cannot, at the cost of a large download and device memory, so it is an opt-in experiment, not a replacement.

## Decisions

- **Model: U²-Netp** (4.6 MB, Apache-2.0 repository). U²-Net and ISNet-general-use were measured and are 38x larger (176 to 179 MB) with no better agreement with the plain-wall cut, so they are ruled out for a phone. Digest pinned in `packages/local-cutout/src/model.ts`.
- **Runtime: onnxruntime-web, WebAssembly, single thread.** Threads need cross-origin isolation headers (COOP/COEP) that would change how the whole app embeds content; not worth it for an experiment.
- **Isolation.** The runtime lives in `packages/local-cutout` and its own worker. Only `features/upload/use-smart-cutout.ts` may import it, by dynamic `import()` after the flag check and a click (lint-enforced). Its files are named `local-cutout-*` / `ort-wasm-*`, are excluded from the service-worker precache, and have their own bundle budget (the shell budget is unchanged).
- **Flag is a runtime switch**, not a build variable, so one build serves both states and tests flip it per browser.
- **Same origin, verified.** The model is served from `/models/u2netp.onnx` (git-ignored, fetched by `scripts/models/fetch-model.mjs`, digest-checked) because the upstream release host sends no CORS headers. The worker also checks the digest before creating a session, so a wrong or tampered file is refused.
- **Pipeline.** The worker returns a 320 px model input of the upright decoded photo; the model returns a probability map; `EditOps.mask` multiplies the alpha by a sharpened version of it (smoothstep 0.4 to 0.6) before crop, turns and flip so the cut follows the picture through edits. A mask that removes under 1% or over 99% is treated as `unavailable`.
- **Scope.** Single upload only, offered only after `unavailable`. No batch or import use. No tolerance slider (the colour method's controls do not apply); Undo restores the original.
- **Cancel** terminates the worker; a late result from a cancelled run is discarded; any failure leaves the original and shows a message.

## Risks

- Measured on a desktop, the 320 px mask is coarse: agreement with the plain-wall cut is only about 0.75 IoU and garments get a wide halo. On this wardrobe it is worse than the colour method on plain walls, and it did not fix the one photo with a non-plain border. Hence: experiment only.
- Download is large for mobile data (about 19 MB raw, about 8 MB measured on the wire from a compressing preview server). Phone speed and memory are NOT measured; they need a physical test.
- No separate weight licence is stated upstream: only the code licences were checked.

## Migration Plan

None. The flag defaults to off, nothing is stored, removing the package removes the experiment.
