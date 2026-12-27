## Why

Phase 8, first part. Compositions exist only in memory (Phase 7). A member must be able to leave and come back, on another device, and never lose or silently overwrite work.

## What Changes

- Relational storage of outfits: one draft and at most one published version per outfit, placements as rows (ADR 0007, 0008), owner-scoped by composite keys and row level security.
- `save_draft` with a per-outfit revision and a per-save operation key: retried requests are idempotent, an out-of-date writer is rejected, a draft deleted elsewhere is never recreated.
- `get_outfit`, `list_outfits` (keyset paging; published grid and a separate drafts view), `discard_draft`, `delete_outfit`.
- Editor autosave: debounced after gestures, one save in flight, dirty until acknowledged, retried with the same operation, recovery choices on conflict (reload, or save as a separate copy).
- Outfits screen lists drafts and published outfits; `/outfits/$id/edit` reopens a draft.
- Publishing, preview generation, duplication and garment links are separate changes in this phase (`publish-outfits`, `outfit-discovery`).

## Capabilities

### Modified Capabilities

- `outfits`: adds draft save semantics. The accepted Publication scenarios (obsolete revision rejected with recovery; published view unchanged by drafts) are exercised, not restated.

## Impact

Migration `20270104000000_outfits.sql`, generated types, `packages/database/src/outfits.ts`, `History.reset`, editor screens, strings (en, uk, fr), pgTAP, integration and e2e tests.

Draft-only outfits count against `max_outfits` as rows; `usage.outfit_count` stays the count of published outfits and is maintained by publication (next change).
