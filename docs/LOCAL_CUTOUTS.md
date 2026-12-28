# Experimental on-device cutouts (Phase 15)

Status: experiment, **off by default**, not recommended for general use. Spec: `images` capability, requirement "Experimental local cutout".

## What it is

When the plain-wall background removal cannot separate a photo, a small segmentation model can be run in the browser instead. Everything runs on the device in a worker; the photo is never sent to an inference service. The flag is per browser:

```js
localStorage.setItem('sw.experiment.localCutout', 'on') // off: remove the key
```

With it on, the single-upload screen shows "Try the smart cutout on this device" **only** when the plain-wall method reported "unavailable". The first use downloads the runtime and the model (see below), then shows a before and after preview with Cancel and Undo. Cancel, a missing or mismatched model, or any failure leaves the original photo to upload as it is.

To run it locally: `node scripts/models/fetch-model.mjs` (downloads the model into `apps/web/public/models/`, git-ignored, and checks the pinned SHA-256), then start the app and set the flag. Deployed builds do not include the model unless the operator adds that step; without it the offer fails safely with "model not available".

## Evaluation

Done off-repo on the owner's 82 sample photos, using the same ONNX models in Node on a desktop CPU. Only aggregates are recorded; no photo or derived image is in the repository. **None of this is phone evidence.**

| Model            | Size on disk | Median time per photo (desktop CPU) | Agreement with the plain-wall cut (mean IoU, 24 photos) |
| ---------------- | -----------: | ----------------------------------: | ------------------------------------------------------: |
| U²-Netp (chosen) |       4.6 MB |            about 190 ms (320 px in) |                                                   0.753 |
| U²-Net           |     176.0 MB |                         about 0.8 s |                                                   0.769 |
| ISNet general    |     178.6 MB |                    about 2 s (1024) |                                                   0.743 |

- IoU is measured against the app's own flood-fill cut. That is a rough reference, not ground truth: it shows how much the two methods disagree, and on a plain wall the flood fill is usually the better one.
- Raising or lowering the threshold changed the mean IoU by under 0.01 (0.753 to 0.744 across 127, 180, 220 and 240 of 255), so the wide halo around garments comes from the model's coarse 320 px mask, not from low-probability fuzz.
- Of 82 photos, 1 (a phone screenshot) has a border that is not a plain wall. U²-Netp removed the screenshot's interface and frame but kept the grey panel around the shirt, so it does not fully solve that photo either.
- Memory was **not measured** (the Node process figure accumulates across models and says nothing about a phone) and phone speed was **not measured**.

### Download

- Model 4,574,861 bytes. Runtime (`ort-wasm-simd-threaded.wasm` 14,848,852 bytes plus a 24,738-byte loader) about 14.9 MB. About 19.4 MB raw.
- Browser test, desktop Chromium: 19.9 MB uncompressed from the dev server; **about 8.1 MB on the wire** from the production preview server, which compresses the runtime. A real host may differ.

### Licences (read from upstream, not legal advice)

- U²-Net repository: Apache-2.0 (code). DIS (ISNet) repository: code and evaluation Apache-2.0; its DIS5K dataset has separate terms. onnxruntime: MIT. rembg, the source of the ONNX file: MIT.
- Upstream states no separate licence for the trained weights. This is an open question to resolve before any non-experimental use.

## Isolation

- Own package `packages/local-cutout`; imports no other workspace package. Only `features/upload/use-smart-cutout.ts` may import it (ESLint, with tests), by dynamic `import()` after the flag check and a click.
- Own worker; the main worker and the entry bundle do not include the runtime (entry 272.7 KB gzip after the change, within the 320 KB budget; the experiment's 34.8 KB gzip of scripts has its own budget of 60 KB).
- Not precached: the service worker excludes `local-cutout-*`, `ort-wasm-*` and `models/**`; the bundle check fails if `sw.js` mentions them, and the built-app test confirms nothing of the experiment is in Cache Storage.
- One thread, so no COOP/COEP headers are needed. The model is served from the app's own origin (the upstream host sends no CORS headers) and its SHA-256 is verified before a session is created.

## Test evidence

`apps/web/e2e/local-cutout.spec.ts`, Chromium (dev server) and the built `pwa` project (service worker in the fetch path):

- Flag off: across the whole session, including the worker's install, no request for the model, runtime or experiment chunk; nothing of it in Cache Storage; nothing offered. A mutation making the flag always on fails this test.
- Flag on, on a generated noisy-background fixture: the offer appears only after "unavailable", the model runs, the result shows a transparent wall and an opaque object, no request carries a body or goes to another origin, and the stored asset has alpha; Undo restores the photo.
- Cancel: the work stops, nothing changes afterwards, and the original uploads without alpha.
- Failure: a 404 and wrong bytes under the model's name each show a message and leave the original.
- Accessibility scan (WCAG 2.1 A/AA, serious and critical) of the offer, the preview and the failure message.
- Unit tests: model tensor and mask helpers, the mask step (stretching, edge sharpening, turns and crop, all-or-nothing masks), boundary lint rules, the bundle check.

## Recommendation

Do not enable by default. On this wardrobe the plain-wall method is better where it applies, and the model leaves a halo (about 0.75 agreement, wider soft edge) that would bring back the "wrapped in background" look the tolerance slider was added to remove. Its one useful niche is a photo with a busy backdrop, which the owner's set has almost none of. Revisit with a higher-resolution model that is small enough for a phone, and only after a physical-device check of download, time and memory.

## Pending physical tests

On the owner's phone, with the flag on: first-use download over mobile data, time to preview, whether the page survives (memory), and whether a photo with a busy backdrop gives a result worth keeping.
