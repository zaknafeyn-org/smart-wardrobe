## Decisions

- **Copy source.** The grid shows the publication, so a copy starts from it; an outfit with no publication copies its draft. A newer draft of the same outfit is deliberately not copied: the member copies what they see.
- **Copy identity.** The client chooses the new outfit id and an operation key. The server answers a repeated key with the first answer (`outfit_ops.omitted` keeps the count), and an id that already exists under another operation is `operation_conflict`, so a lost response never produces two copies. A copy is a draft: it does not count as published use, and it respects `max_outfits` like any outfit.
- **Archived garments.** Omitted in the copy only (the source is untouched), z indices renumbered contiguously, and the omitted count returned so the screen can say so. Zero remaining is `no_active_garments` and creates nothing. Archived garments never block viewing or editing the original.
- **Garment matching.** PRODUCT_SPEC says any selected garment is the default. `p_match = 'all'` is an option shown once two or more are selected. At most ten garments, otherwise `invalid_selection`. Lookups use `outfit_items_garment_idx (owner, clothing_id)`.
- **Published versus private.** Use is always counted on published versions, so a draft never makes a garment look used. Drafts that reference a garment are shown in a separate private section and in the Drafts view of the Outfits screen.
- **Usage sorts.** `used_desc` / `used_asc` order by the distinct published outfit count with the id as tie-breaker; the cursor carries the count as text like other sort keys. The count is computed per row from the garment index; it stays within the page size limit and is measured by the existing keyset walk tests, not cached.
- **Search param.** `/outfits?garments=<id>` accepts one id or a list, drops anything that is not a UUID and keeps at most ten. The key is always set explicitly because the router merges unvalidated parameters back in.

## Risks

Per-row usage counting is fine at the household sizes in the quotas; if a wardrobe grows far past them a maintained counter would replace it, which is a data-model change for its own ADR.
