# Proposal

## Why

The edit page lists the common colors as words, which takes space and is slower to scan than seeing the color (issue #23).

## What Changes

- On the garment edit page, each common color shows a small colored square next to its checkbox instead of its name; multicolor shows a round gradient.
- Hovering shows the color name, which also remains the checkbox's accessible name.
- Custom colors and the filter sheet are unchanged.

## Capabilities

### New Capabilities

None.

### Modified Capabilities

- `wardrobe`: how common colors are presented when editing a garment.

## Impact

`apps/web/src/features/wardrobe/`. No data, API or translation changes.
