## Why

Phase 8, second part. Drafts exist (save-outfit-drafts) but nothing is published: the grid has no previews and a member cannot hand a finished look to their other devices. The phase's acceptance is that a look published on a phone opens on a desktop, and that editing it there changes nothing in the published view until it is published again.

## What Changes

- `publish_outfit`: promotes the draft atomically with a preview prepared for exactly that draft revision, a name and at least one layer. A failed publication changes nothing.
- Previews are stored images (768 px picture plus a grid thumbnail) uploaded through the existing private upload function with a new preview mode: reservation, byte accounting against the owner and the shared ceiling, no item slot, retry-safe, cleanup through the existing asset lifecycle.
- A preview records the renderer version and the ordered garment images it was rendered from. Publication recomputes them under lock and refuses a mismatch (a garment image was replaced after preparing); a preview for an older draft revision is refused.
- Republishing retires the previous preview (owner charge ends at once, objects are deleted by the asset cleanup). Deleting an outfit retires its preview. A preview that is uploaded but never published is retired after an hour, by the owner's next preview or by the scheduled asset cleanup.
- The grid shows the last publication's preview; a replaced garment image marks the preview as outdated (computed on read, shown as a badge) so it is never silently wrong. Re-rendering outdated previews is Phase 9 work.
- Editor: publish panel with progress and recoverable errors; strings in en, uk, fr.

## Capabilities

### Modified Capabilities

- `outfits`: adds publication atomicity and preview identity. The accepted Publication scenarios (grid shows the last publication while a draft exists; obsolete revision rejected) are exercised, not restated.

## Impact

Migration `20270105000000_publish_outfits.sql`, upload function, `image-processing` preview encoder, database client, editor screens, pgTAP, integration and e2e tests. A real phone publishing and a second physical device remain pending physical checks.
