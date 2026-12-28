## 1. Pixel step and pipeline

- [x] 1.1 Tolerance and enclosed parameters in the removal, exported automatic tolerance, the used tolerance reported in the prepared payload; unit tests (exact vs nearby colours, halo and shadow, enclosed on and off, range limits, unchanged defaults)
- [x] 1.2 Edit operations carry the parameters; the operation key of the import includes them without changing the default key

## 2. Live preview session

- [x] 2.1 Worker session: open once, cut on demand with a small WebP preview, close; client drops superseded answers
- [x] 2.2 Shared hook that owns a session for a file and edits, exposing live preview, value, automatic value and busy

## 3. Screens

- [x] 3.1 Shared control (slider, reset to automatic, enclosed checkbox) with accessible names and strings in en, uk, fr
- [x] 3.2 Single upload and replace screens
- [x] 3.3 Batch review rows (Adjust panel, one open session)
- [x] 3.4 ZIP import (archive-wide value, live samples, operation key)

## 4. Verification

- [x] 4.1 E2E on Chromium, WebKit and Firefox: halo fixture cleaned by the slider live, reset, enclosed on and off, per-row independence in a batch, replace, import samples and stored result, retry safety
- [x] 4.2 Accessibility scan of the control; PROGRESS evidence and risks; validate and archive
