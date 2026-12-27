## 1. Storage and functions

- [x] 1.1 Migration `20270105000000_publish_outfits.sql`: preview assets (`kind`), reservation identity (outfit, revision, ordered garment images), `publish_outfit`, `reserve_preview`, `finalize_preview`, preview retirement and orphan sweep, preview keys and outdated flag in reads, `delete_outfit` retires the preview
- [x] 1.2 pgTAP `publish_outfit.test.sql`: service-only, replay, stale and unknown outfits, identity recorded, byte and item accounting, name required, earlier-revision preview refused, replaced image refused, success, retry, draft after publication leaves it byte-identical, outdated flag, republish retires the old preview, orphan sweep, other members, deletion
- [x] 1.3 Mutation checks: no identity comparison, old preview not retired, no retry replay, no revision check

## 2. Upload function and client

- [x] 2.1 Preview mode in the upload function (revision-bound reservation, 768 px limit, no item), unit tests for order, validation and mismatched replays
- [x] 2.2 WebP preview encoder in the worker (`encodePreview`) with budget tests
- [x] 2.3 Client: `uploadOutfitPreview`, `publishOutfit`, error codes; integration tests through the real function and storage (private objects, byte charge without item, atomic publication, replaced image, rules, quota, republish deletes old objects)
- [x] 2.4 Editor: publish panel and flow (settle draft, render, encode, upload, publish), preview thumbnails and outdated badge in the grid, strings in en, uk, fr
- [x] 2.5 e2e acceptance: publish on a phone-sized touch context, open on a desktop context, change a draft, published row and preview unchanged until republished, republish; outdated badge

## 3. Close-out

- [x] 3.1 Full pipeline, PROGRESS entry, archive
