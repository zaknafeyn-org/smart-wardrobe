## Context

Phase 5 reserves capacity, stages immutable `<owner>/<reservation>/{main,thumb}.webp` objects, verifies them through the Storage API and finalizes in one transaction. Cleanup deletes abandoned staged objects and frees capacity only after confirmation. Replacement reuses all of it.

## Decisions

- **Same endpoint, optional `item_id`.** One validated path, one rate limit, one cleanup. Category fields are ignored for replacement.
- **Reservation kinds.** A replacement reservation has `reserved_items = 0`, a signed `personal_bytes` (new minus old, charged at commit), `physical_bytes` = full new size (staged, checked against the global ceiling and held in the owner's and global reserved bytes) and the item's current asset id. Abandoned ones are released by the existing cleanup.
- **Limits.** Positive personal growth (`delta > 0`) is refused with `byte_limit` when `stored + reserved + delta` exceeds the quota; `delta <= 0` always passes, so a member over a lowered limit can shrink. The global ceiling is checked on the full new size because both versions coexist physically until the old one is deleted.
- **Finalize.** Locks global then owner usage (the Phase 5 order), then the reservation, then the item. If the item's `image_id` differs from the recorded asset the call fails with `conflict` and changes nothing; the staged objects are left to expiry cleanup. On success: new asset row, `image_id` swapped, old asset `pending_delete`, personal stored bytes `+= delta`, global stored bytes `+= new size`.
- **Old asset cleanup.** `claim_pending_assets` leases rows; the cleanup function deletes the old objects, confirms absence, then `release_asset` lowers global stored bytes and deletes the asset row. A crash before confirmation keeps global capacity charged. Replays of a committed replacement return the same result.
- **Aspect ratio** changes are safe now (nothing links to assets yet); outfits will contain-fit the new asset when they exist.

## Risks / Trade-offs

A conflict leaves staged objects until expiry (15 minutes). The user's reserved bytes are held at the full new size during staging, which can briefly refuse a second parallel upload near the limit.
