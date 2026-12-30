## Why

Common color names take up space in the wardrobe filter sheet, while the item edit screen already shows compact swatches.

## What Changes

- Show a swatch to the right of each common-color checkbox instead of a visible name, matching item edit. Use a round gradient for Multicolor.
- Keep the translated checkbox name for assistive technology and show it on hover.
- Leave custom-color labels and filtering behavior unchanged.

## Capabilities

### Modified Capabilities

- `wardrobe`: Extend the existing common-color swatch requirement to every wardrobe common-color checkbox group, including filters.

## Impact

Implementation is limited to `apps/web/src/features/wardrobe/FilterSheet.tsx` and acceptance coverage in `apps/web/e2e/clothes.spec.ts`. The item edit screen already complies; no data or API changes are needed.
