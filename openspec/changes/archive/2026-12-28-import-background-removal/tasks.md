## 1. Import state

- [x] 1.1 Prepare up to three sample rows in the review (sequentially), keep original and result thumbnails, release them on reset or when the review closes
- [x] 1.2 Archive-wide switch (default on) in the import state
- [x] 1.3 Cut during row preparation when the switch is on; operation key includes the choice; per-row outcome stored

## 2. Screen

- [x] 2.1 Review section with the sample pairs, the switch and an explanation; result list labels removed and could-not-remove rows
- [x] 2.2 Locale strings (en, uk, fr) and accessible names

## 3. Verification

- [x] 3.1 Unit tests for the operation key and outcome labels
- [x] 3.2 E2E: archive with a white-wall photo shows samples, import stores transparent; switch off stores as is; busy photo imports unchanged with the right label; retry does not duplicate; Chromium and WebKit
- [x] 3.3 Accessibility scan of the new section; PROGRESS evidence and risks; validate and archive
