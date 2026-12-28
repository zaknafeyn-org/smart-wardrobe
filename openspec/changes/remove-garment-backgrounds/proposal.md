## Why

Garments composed into an outfit are drawn as opaque rectangles. Most real photos (catalog shots, phone photos on a white wall) have a background baked in, so a layer hides the layers below it. The product assumed transparent garments, but the only planned cutout work is the experimental, flag-off model in Phase 15. People need transparent garments from ordinary photos now.

## What Changes

- When a file is chosen for upload or for replacing an item's image, the app detects whether its background is already transparent.
- If it is not, the review offers to remove the background automatically, shows the result next to the original, and lets the person undo the removal and keep the original photo. Uploading with the background is always possible.
- Removal is plain-background removal: it runs on the device, needs no model download and sends no image anywhere. It handles near-uniform backgrounds (white or light studio shots, a plain wall). Photos with busy backgrounds are told apart and left unchanged with a clear message.
- The result is stored as the usual transparent WebP, so the outfit editor, previews, share links and exports need no change: a garment is already without a background when it is added to an outfit.
- Phase 15 (an on-device model for hard backgrounds) stays a separate, later change.

## Capabilities

### New Capabilities

None.

### Modified Capabilities

- `images`: adds detection of an existing transparent background, an automatic removal offer with preview and undo, and the rule that uploading with the background stays possible. The existing processing, review and server-verification requirements are referenced, not restated.

## Impact

- `packages/image-processing` (a pure pixel step and detection, run in the existing worker), the upload review rows and the replace-image screen in `apps/web`, locale strings (en, uk, fr), tests and a generated fixture set.
- No database, storage or edge-function change: the upload handler already accepts WebP with alpha. No new dependency, no network use, no paid service.
- Baseline requirements referenced: images "Processing", "Review", "Server verification"; lifecycle "Image replacement".
