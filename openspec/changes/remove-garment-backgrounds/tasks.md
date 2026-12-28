## 1. Pure pixel step

- [ ] 1.1 Add border-based transparency detection and near-uniform background removal (flood fill, soft edge, decontamination) to `packages/image-processing`, with unit tests on generated fixtures: white, light-grey and coloured plain backgrounds, a transparent image, a busy background, a white garment on white, an interior hole not connected to the border, a fully uniform image, and edge halo.
- [ ] 1.2 Add the removal to the edit pipeline after flip and before trim, with an explicit outcome (`kept`, `undone`, `unavailable`) and the safety valve; keep the opaque-photo warning working.
- [ ] 1.3 Run it in the existing worker and surface the outcome to callers.

## 2. Upload review and replacement

- [ ] 2.1 Review rows: detect on add, show original beside the result over a checkerboard, undo and redo per row, a clear message when unavailable; other rows are unaffected.
- [ ] 2.2 Replace-image screen: the same offer, preview and undo before the item changes.
- [ ] 2.3 Locale strings (en, uk, fr), accessible names and live-region announcements; keyboard operable.
- [ ] 2.4 No component imports from the image package directly (use the feature hook layer).

## 3. Verification

- [ ] 3.1 End to end: a white-background photo uploads transparent and, added to an outfit with another garment, does not hide it (pixel check of the stored image and of the editor frame); undo uploads the original; a transparent PNG shows no offer; a busy photo shows the message and still uploads; replacement path; Chromium, WebKit and Firefox where the specs run.
- [ ] 3.2 Accessibility scan of the review with a removal row; no new serious findings.
- [ ] 3.3 Record results, a real-phone check on the owner's sample photos, and the quality and memory risks in `docs/PROGRESS.md`; validate specs and archive after verification.
