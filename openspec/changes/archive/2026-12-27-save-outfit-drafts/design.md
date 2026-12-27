## Context

ADR 0007 stores placements relationally; ADR 0008 keeps draft and published versions apart and compares revisions. Architecture: debounced saves after gestures, one save per draft in flight, dirty until acknowledged, idempotent retry, never replace a newer draft in the background.

## Decisions

- **Versions by kind.** `outfit_versions` holds at most one `draft` and one `published` row per outfit (`unique (outfit, kind)`), so promotion is a data move inside one transaction rather than a pointer swap.
- **One revision per outfit.** `outfits.revision` increases on every draft save, discard and (later) publication. Clients send the revision they last saw; any mismatch is `stale`. A coarse counter is enough: a couple's wardrobe has no concurrent editors of one look beyond two tabs.
- **Client-generated outfit id and per-save operation key.** A lost first response cannot create two outfits and a retry cannot conflict with itself: replaying an operation returns its original revision. Operations older than a day are pruned per outfit on write.
- **No silent recreation.** `expected > 0` for an unknown outfit is `not_found`, so a draft deleted on another device is not resurrected by a late autosave. The editor offers "Save as copy" (new id, expected 0).
- **Rules enforced in the transaction.** 1–30 layers, one layer per garment, contiguous stacking, frame-bounded centers, positive sizes, ratio and background formats, owner-only garments and tags. A newly placed garment must be active; an archived garment is kept only if the outfit already used it. Empty compositions are never saved.
- **Doubles.** Normalized values are `double precision` and read back with `extra_float_digits = 1`, so a composition round-trips byte-identically through the serializer.
- **Draft-only outfits and quota.** Rows in `outfits` are capped by `max_outfits` (so drafts cannot grow unbounded); `usage.outfit_count` counts published outfits only and is not touched here.
- **Writes only through functions**: tables are select-only to members; functions are SECURITY DEFINER with an empty search path and `private.require_member()`.

## Risks

- A save that fails permanently (`rejected`) leaves local work unsaved; the editor says so and keeps the work on screen rather than discarding it.
- Browsers may drop a request during page hide; unsaved work triggers a leave warning, and the flush is best-effort.
