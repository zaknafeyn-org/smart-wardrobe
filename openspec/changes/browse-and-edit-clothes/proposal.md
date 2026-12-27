## Why

Garments can be uploaded (phase 5) but not seen, found or maintained. Browsing, filtering, editing and bulk maintenance are the core daily use of the wardrobe.

## What Changes

- Garment attributes: size, brand, location, seasons, notes, favorite, tags and colors (custom or translated common palette), with owner-bound constraints and an updated-at and revision trigger.
- Server functions: `list_items` (filters, escaped search, four sorts, keyset cursor with the full sort tuple and id), `get_item`, `update_item` (revision-checked, transactional with tags and colors) and `bulk_update` (all-or-nothing, foreign id rejects the whole request).
- The Clothes grid reads real items with thumbnails, load more, filters, archive view, read-only detail, a separate edit screen, favorites and multi-select with bulk actions. Filters, loaded batches, selection and scroll survive leaving and returning within the session and are cleared on sign-out.
- Retire the phase 3 sample fixtures; their behaviours (Back closes detail, focus return, missing-item deep link, grid columns) are re-proven on real items.

## Capabilities

### New Capabilities

None.

### Modified Capabilities

- `wardrobe` — adds revision-checked editing, stable paging and signed-out state clearing. Existing Grid and Bulk actions requirements are implemented, not altered, except the used/unused filter and usage sorts, which are deferred.

## Impact

One migration, regenerated types, pgTAP, integration and e2e tests, locale strings. Deferred to later changes: used/unused filter, most/least-used sorts and linked outfit previews (need outfits, phase 8); image replacement, multi-file review and tag suggestions (next change, `replace-and-review-images`).
