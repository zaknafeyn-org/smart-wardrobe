## Why

Garments need a stable, owner-bound taxonomy and shared dictionaries before images (phase 5) and browsing (phase 6) can reference them.

## What Changes

- Per-owner categories and children seeded exactly once on activation (and backfilled for existing members); never reseeded.
- Owner-managed tags, storage locations and custom colors with normalized unique names.
- Server functions for atomic reorder and for removing a category or child with mandatory reassignment of active and archived items.
- A minimal `clothing_items` table (owner, category, child, name, archive state, revision) so ownership constraints and moves can be proven now. Image columns arrive with phase 5.
- Management UI under Profile: categories (add, rename, reset, reorder with move buttons, remove with destination), tags, locations and colors, in en/uk/fr.

## Capabilities

### New Capabilities

None.

### Modified Capabilities

- `catalog` — adds seeding, sibling-name, order-integrity and reassignment requirements. Existing Classification and Organization requirements are implemented here, not altered.

## Impact

One migration, regenerated types, pgTAP and integration tests, new Profile sub-screens, locale strings. Drag-and-drop reordering is deferred; move buttons ship now.
