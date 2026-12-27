## Context

ADR 0008: separate versions, compare revisions, promote atomically. SECURITY: previews count against the global ceiling; preview identity is the publication revision plus renderer version plus ordered garment asset revisions.

## Decisions

- **Preview as an image asset.** The preview pair is an `image_assets` row of `kind = 'preview'`, created through `reserve_preview` / `finalize_preview`, which mirror the garment functions but take no item slot. This reuses reservation replay, expiry cleanup, immutable keys, `pending_delete` and the asset cleanup instead of inventing a second storage lifecycle. Previews are charged to the owner like any stored bytes: SECURITY counts them "separately against the global ceiling", and its per-account example (items plus 100 previews) includes them in the account total, so they count towards both the owner's byte quota and the shared ceiling without taking an item slot.
- **Identity** is the draft revision, the renderer version and the ordered garment image ids (ARCHITECTURE). The reservation stores all three at reservation time; the client sends its renderer version (`PREVIEW_RENDERER`) and the server accepts only `private.preview_renderer()`, so raising it refuses old clients and marks every older preview outdated. `publish_outfit` recomputes the ids under the outfit lock and compares: any change fails with `conflict` and nothing is promoted. The published version stores the same ids (`preview_snapshot`); a mismatch with the current garment images is `previewStale`, computed on read.
- **Promotion.** The draft row becomes the published row (`kind` flip) after the previous publication is deleted in the same transaction; placements and tags move with it, so there is no copy to drift. `outfit_count` increases only for a first publication.
- **Retry safety.** The preview operation key doubles as the publication operation: the reservation is marked published, and a repeated call after a lost answer returns the revision it produced.
- **Lock order** matches the rest of the system: owner usage row, then the outfit; capacity rows are touched only by the preview functions (global, usage) and the asset cleanup.
- **Cleanup.** Retiring a preview moves its asset to `pending_delete` and ends the owner's charge immediately; the shared ceiling is released only after the Storage API confirms deletion (existing asset cleanup). Orphan previews (uploaded, never published) are retired after an hour: swept for the owner whenever they reserve another preview, and for every owner by the scheduled asset cleanup (`claim_pending_assets` runs the sweep first), so an owner who never returns is not charged forever.
- **Rendering on the client.** The editor renders the saved composition from the stored garment images at 768 px and encodes WebP in a worker (`encodePreview`, same budgets as garment images). The server validates the WebP and its size; it does not re-render.

## Risks

- A preview is only as truthful as the client that rendered it; the server can check identity and format, not pixels.
- Outdated previews are flagged, not refreshed, until Phase 9. ARCHITECTURE describes marking previews stale in the replacement commit and enqueuing regeneration; this change computes staleness on read from the stored identity instead (same visible result, no write on replacement) and leaves regeneration to Phase 9.
- Editing after publishing creates a draft on the next save; the draft view and the grid then show different versions by design.
