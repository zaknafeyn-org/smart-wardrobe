## 1. Database

- [x] 1.1 Migration `20270106000000_outfit_discovery.sql`: `duplicate_outfit`, `list_outfits` with garments and match mode, `list_items` with usage filter and sorts, `outfit_ops.omitted`
- [x] 1.2 pgTAP `outfit_discovery.test.sql`: published-only discovery, any/all, limits, other members, usage filter and sorts with keyset paging, duplicate (source choice, replay, id conflicts, other members, archived omitted, none left, limit, not counted as published)
- [x] 1.3 Mutation checks: finds drafts in published view, usage counts drafts, copy keeps archived garments, copy prefers the draft, any/all swapped
- [x] 1.4 Regenerated types

## 2. Client and screens

- [x] 2.1 `duplicateOutfit`, `listOutfits` garments and match, `ItemFilters.usage`, `used_*` sorts; unit and integration tests (full usage walk equals one ordered query)
- [x] 2.2 Garment detail: published strip with count, view-all link, private drafts section
- [x] 2.3 Outfits screen: garment filter chips and picker, match-all toggle, duplicate with warning and failure messages, malformed links ignored
- [x] 2.4 Clothes: usage filter and sorts; strings in en, uk, fr
- [x] 2.5 e2e `discovery.spec.ts` on Chromium and WebKit

## 3. Specs and close-out

- [x] 3.1 Spec deltas: modify Publication, Discovery and previews, remove the duplicated requirement; validate
- [x] 3.2 Full pipeline, PROGRESS entry, archive
