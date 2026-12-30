## Decisions

1. Reuse the item edit screen's `paletteSwatches` mapping and shared `CheckGroup` in `FilterSheet`. Set `swatchOnly` for common palette entries and `round` only for `multicolor`. The filter sheet and item edit screen are the only current renderers of common-color checkboxes; read-only item detail text is not in scope.
2. Keep the existing translated labels. `CheckGroup` provides the visually hidden accessible label and native hover tooltip, and keeps the swatch out of the accessibility tree. Custom-color options retain their visible labels and existing swatches.
3. Keep the existing palette values, checked state, toggles, and filter reset intact. Swatches change presentation only and do not affect how color selections combine or match items.
