## Why

Phase 9 requires archive, restore and permanent removal of garments with a preview of what the removal affects and explicit consent, for both draft and published data. Archive and restore already exist; permanent removal does not.

## What Changes

- `deletion_impact` (read-only) and `purge_item` (confirmed, replay-safe): remove an archived garment, its image charge and its references from every draft and publication, close up stacking, delete outfits that would be empty, remove an emptied publication while keeping a draft that still has layers, discard an emptied draft beside a surviving publication, retire previews of removed publications, and bump the revision of every changed outfit.
- The server recomputes the dependency set under lock and compares it with what the member confirmed; any difference stops the purge (`impact_changed`).
- Garment detail offers "Delete permanently" on archived garments only, with an impact dialog and an explicit confirmation.

## Impact

Baseline requirement referenced: Purge (lifecycle). It is modified, not duplicated. New migration `20270107000000_purge_garments.sql` adds `purge_ops`, `deletion_impact`, `purge_item`. Sharing links do not exist until §11, so the impact lists none and nothing is revoked.
