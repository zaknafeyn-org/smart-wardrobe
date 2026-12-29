# Design

## Context

`CheckGroup` in `ItemFields.tsx` renders all option lists and already draws a dot for custom colors. Common colors are stored as keys without color values.

## Goals / Non-Goals

**Goals:** the edit page shows common colors as swatches, accessibly.

**Non-Goals:** custom colors, the filter sheet, the read-only detail view, a custom tooltip component.

## Decisions

- An opt-in `swatchOnly` flag on a `CheckGroup` option, so other lists do not change.
- Swatch values live in the web feature; the type requires one for every palette key.
- The name stays as visually hidden text (accessible name) and as the native `title` (hover). A custom tooltip was not worth a new component.

## Risks / Trade-offs

- Touch screens have no hover, so on a phone the name is not visible; screen readers still announce it. Similar colors (blue and navy, white and beige) rely on their swatch there.
