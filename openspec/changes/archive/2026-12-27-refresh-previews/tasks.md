## 1. Database

- [x] 1.1 Migration `20270108000000_refresh_previews.sql`: reservation target, `reserve_preview` for the publication, `refresh_preview`, target check in `publish_outfit`
- [x] 1.2 pgTAP `refresh_previews.test.sql`: stale after an image change, reservation target and renderer, refresh before upload, wrong target both ways, other member, images changed again, success keeps composition, publication time, revision and outfit count, old preview retired and uncharged, draft untouched, replay
- [x] 1.3 Refresh bound to the publication time it was drawn from; restore keeps links (`archive_restore.test.sql`)
- [x] 1.4 Mutation checks: no image compare, old preview kept, snapshot not updated, target unchecked, publish accepts any target, revision check on the publication

## 2. Upload function and client

- [x] 2.1 Target through the upload function, client and harness; `refreshPreview`; unit tests and integration (real function and storage, old objects deleted by cleanup)
- [x] 2.2 Outfits screen queue (`useRefreshPreviews`), status and retry, strings in en, uk, fr
- [x] 2.3 e2e `refresh.spec.ts`: real image replacement of another shape, grid redraws the preview, nothing else changes; failure path in `publish.spec.ts`; purge redraws the remaining outfit
- [x] 2.4 Contain-fit test for an image of another shape

## 3. Specs and close-out

- [x] 3.1 Spec delta; validate
- [x] 3.2 Full pipeline, PROGRESS entry, archive
