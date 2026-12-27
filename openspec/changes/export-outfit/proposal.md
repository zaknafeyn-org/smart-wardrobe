## Why

The second half of Phase 7: a composition needs a frame ratio, a background, stacking control and an image out of the app.

## What Changes

- Ratios 4:5, 1:1 and 5:4 with the rules for switching (centers kept, no stretch, no layer larger than the frame).
- Backgrounds: white (default), transparent (checkerboard only in the editor) or a custom `#RRGGBB`, independent of the app theme; validated by the domain model.
- Export to PNG or JPEG without guides or checkerboard: PNG keeps alpha, JPEG composites on the background or white; sequential decode of full-size garments.
- Sharing in two steps (prepare, then Share or Download) because iOS requires a fresh user activation; falls back to download when sharing is unavailable or refused.

## Capabilities

### Modified Capabilities

- `composer`: adds ratio and background rules and the share fallback. The accepted export scenario (PNG alpha, JPEG matte, no controls) is exercised, not restated.

## Impact

Domain (`setRatio`, `setBackground`, validation), editor UI, export module, strings, e2e. Real native sharing on a phone stays a pending physical test.
