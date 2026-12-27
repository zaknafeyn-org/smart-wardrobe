## Why

Phase 7 of the plan: the Phase 0 editor prototype must become the real editor, fed by the member's own garments. Drafts and publication are Phase 8, so this change builds the editing surface only.

## What Changes

- Route `/outfits/new` with a Konva renderer ported from the prototype (not copied), generalized to per-ratio frames.
- A picker of active garments: searchable, disabled at 30 layers, a repeated pick selects the existing layer instead of adding one, archived garments cannot be placed.
- Gestures: one finger on a layer drags it, two fingers on a layer pinch and rotate it, gestures on empty canvas pan and zoom the view; a tap on empty canvas deselects.
- Alignment guides against the frame and the other layers while dragging; guides live on a non-listening layer and never reach an export.
- History with one step per gesture or per discrete action, and accessible controls for every action: move, resize, rotate step, flip, stack order, remove, undo, redo, zoom.
- A layers panel, and desktop keys (arrows, Delete, undo and redo).

## Capabilities

### Modified Capabilities

- `composer`: adds the picker rule, accessible control parity and view navigation. Accepted Placement and Editing requirements (one layer per garment, 30 layers, undo of one gesture, export without controls) are exercised, not restated.

## Impact

New dependencies `konva` and `react-konva` in `apps/web`; pure helpers in `packages/outfit-editor` with coverage; locales en/uk/fr; e2e. Not included: ratios, backgrounds, export and share (`export-outfit`), drafts and autosave (Phase 8). Leaving the editor discards the composition until Phase 8.
