## Why

Plain-wall cutting (the `images` Background removal requirement) cannot separate a photo whose backdrop is busy or varied, and the person is left with the original. PLAN §15 asks for an evaluation of an on-device segmentation model for those photos, behind a disabled flag, with no image ever sent to a service.

## What Changes

- An experimental on-device cutout using the U²-Netp model through the ONNX runtime (WebAssembly, one thread), in its own workspace package and its own lazily loaded worker.
- Off by default: a per-browser opt-in (`localStorage` key `sw.experiment.localCutout` = `on`). With it off nothing of the experiment is requested, installed by the service worker or offered.
- With it on, the single-upload screen offers "Try the smart cutout on this device" only when the plain-wall method could not separate the photo. It shows a working state with Cancel, then the existing before/after preview and Undo.
- The model is served from the app's own origin and its SHA-256 is checked before use.
- Evaluation results and a recommendation are recorded in `docs/LOCAL_CUTOUTS.md`.

## Capabilities

### New Capabilities

None.

### Modified Capabilities

- `images`: adds the experimental local cutout requirement. Existing Processing, Review and Background removal requirements are unchanged and are referenced, not restated.

## Impact

- New package `packages/local-cutout` (onnxruntime-web 1.31.1), image-processing mask step, upload feature hook and strings (en, uk, fr), boundary lint rules, a bundle-check budget for the experiment files and a service-worker exclusion, a model fetch script and CI step. No database, API or privileged-key change; no paid service.
