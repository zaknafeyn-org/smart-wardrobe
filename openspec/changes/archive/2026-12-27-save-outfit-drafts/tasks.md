## 1. Storage and functions

- [x] 1.1 Migration `20270104000000_outfits.sql`: `outfits`, `outfit_versions`, `outfit_items`, `outfit_tags`, `outfit_ops` with composite owner keys and select-only row level security
- [x] 1.2 `save_draft`, `get_outfit`, `list_outfits`, `discard_draft`, `delete_outfit`, `garments_for`
- [x] 1.3 pgTAP: replay, stale, deleted draft, rules and refusals, archived retention, published untouched, paging with ties, ownership, limit, discard and delete
- [x] 1.4 Mutation checks: no replay, no archived check, silent recreation

## 2. Client

- [x] 2.1 Generated types and `packages/database/src/outfits.ts`; integration tests including byte-identical round trip and a two-writer race
- [x] 2.2 `DraftSync` (debounce, one in flight, same operation on retry, conflict/deleted/rejected states) with unit tests and mutation checks
- [x] 2.3 Editor autosave, title, status and recovery choices (reload, save as copy), discard; `/outfits/$id/edit`; Outfits screen with Published and Drafts views
- [x] 2.4 Strings in en, uk, fr
- [x] 2.5 e2e: autosave and reopen, empty is never stored, second tab stale save, draft deleted elsewhere

## 3. Close-out

- [x] 3.1 Full pipeline (118 of 118 e2e before one test race was fixed, which passed 3 of 3 repeated), PROGRESS entry, archive
