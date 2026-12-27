## Why

Replacing a garment image, or removing a garment from an outfit by purge, makes the stored preview of every published outfit that shows it wrong. Phase 8 marks such previews outdated; Phase 9 must regenerate them with retries and clean up the old objects.

## What Changes

- `reserve_preview` can target the published version; `refresh_preview` swaps in the new preview if the garment images still match what it was drawn from, retires the old preview and changes nothing else (no composition, publication time, outfit revision or outfit count).
- A reservation for the draft can only publish, a reservation for the publication can only refresh.
- The Outfits screen redraws outdated previews of the visible published outfits in the owner's browser, one at a time, a bounded number per visit, with retry-once on a lost connection, a visible status and a retry action after failure.
- A test pins contain-fit of a replacement image of another shape in its original frame.

## Impact

Baseline requirements referenced: Previews are accounted and retired (outfits), Archive "An item image changes aspect ratio" (lifecycle, already satisfied by `drawSpec`). New migration `20270108000000_refresh_previews.sql` replaces `reserve_preview` (one added defaulted argument) and `publish_outfit`. The server-side renderer for unattended live links belongs to §11 (sharing) and is not built here.
