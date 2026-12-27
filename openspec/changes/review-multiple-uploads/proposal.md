## Why

Phase 6 of the plan calls for multi-file review and tag suggestions. Adding a wardrobe one photo at a time is slow, and the 30-reservations-per-minute rate limit must not turn a large batch into silent failures or duplicates.

## What Changes

- A review screen (`/clothes/review`) for several files at once: local processing one file at a time, batch defaults with per-row overrides (category, subcategory, name), owner-scoped exact duplicate flags against existing images and earlier files of the batch with Skip or Keep, recoverable per-row errors that never consume capacity (the accepted `images` Review requirement).
- Sequential upload through the existing handler. On `rate_limited` the row pauses, counts down and retries with the same operation key, so a resume never creates a second item.
- Suggestions from the member's own data: the most used tags and brands in the chosen category, offered as one-tap chips. Applied right after the item is created through the revision-checked edit.
- `suggest_for_category` (security invoker, so isolation comes from RLS).

## Capabilities

### Modified Capabilities

- `images`: adds the pause-and-resume behaviour under rate limits and the suggestions. The accepted Review scenarios (skip a duplicate, edit rows independently, recoverable errors) are implemented, not restated.

## Impact

One small migration, database client, a new screen and hooks, strings in en/uk/fr, pgTAP, unit and e2e tests. Not included: crop UI, outfit-based suggestions.
