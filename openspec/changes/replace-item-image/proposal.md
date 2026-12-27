## Why

A garment's photo is often wrong (bad crop, wrong colour, better shot). Replacing it must not create a new garment: outfits, tags, links and history keep pointing at the same item id.

## What Changes

- The existing `upload-image` handler accepts an optional item id. With it, the same pipeline (validate, reserve, stage under immutable keys, verify, finalize) swaps the item's image instead of creating an item.
- `reserve_replacement` / `finalize_replacement` (service role only): item count unchanged; personal bytes change by new minus old (a smaller image is allowed while over the byte limit, a larger one is refused); physical bytes are the full new size checked against the global ceiling; the item's current asset id is recorded and finalize refuses with a conflict if it changed meanwhile.
- The old asset becomes `pending_delete`. The personal charge drops at once; the global stored bytes drop only when cleanup has deleted the old objects through the Storage API and confirmed.
- The edit screen offers "Replace image" with the same local processing and error reasons as upload.

## Capabilities

### Modified Capabilities

- `lifecycle`: adds the replacement behaviour (identity kept, conflict, cleanup). The existing capacity requirements ("Reduced limits": a smaller replacement succeeds over the limit; "Reservation expires with a staged object": capacity stays charged until cleanup confirms) are exercised, not changed.

## Impact

One migration, edge function and shared upload module, database client, edit screen, locale strings, pgTAP, integration and e2e tests. Deferred, still unscheduled: multi-file review with rate-limit pause and resume, duplicate checks across a batch, tag and brand suggestions, crop UI.
