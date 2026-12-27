## 1. Database

- [x] 1.1 Migration `20270107000000_purge_garments.sql`: `purge_ops`, `deletion_impact`, `purge_item`
- [x] 1.2 pgTAP `purge_garments.test.sql`: impact outcomes, refusals, changed dependency set, layers and stacking, emptied publication with and without a surviving draft, discarded draft, previews retired, accounting, revisions, replay, other members
- [x] 1.3 Mutation checks: no dependency compare, no stacking close-up, preview kept, no revision bump, no archived check, wrong empty-publication outcome, usage not reversed
- [x] 1.4 Regenerated types

## 2. Client and screens

- [x] 2.1 `deletionImpact`, `purgeItem`, error codes; unit and integration tests (acceptance case through the real API, stale impact)
- [x] 2.2 Garment detail: "Delete permanently" on archived garments, impact dialog with explicit confirmation and refresh on `impact_changed`; strings in en, uk, fr
- [x] 2.3 e2e `purge.spec.ts`: archive a garment used twice and purge it; only the emptied outfit disappears and the other keeps its layers; a change while the dialog is open stops the purge

## 3. Specs and close-out

- [x] 3.1 Spec delta: modify Purge; validate
- [x] 3.2 Full pipeline, PROGRESS entry, archive
