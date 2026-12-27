## Decisions

- **The queue is the stale set.** Staleness is computed on every read from the stored garment-image snapshot and renderer version, so there is no queue table to drift. The owner's client works through the stale previews it can see and the server states what is still stale on the next read.
- **Bound to the images, not to a draft revision.** A refresh preview is reserved against the published version's current garment images. A draft saved meanwhile is irrelevant and does not make it stale. If the images changed again before the refresh lands, `refresh_preview` refuses (`conflict`) and the next visit redraws. The images do not identify a publication, so the refresh also carries the `published_at` it was drawn from: a republication of the same garments in a new layout meanwhile makes it conflict instead of installing the old layout's picture.
- **Nothing else moves.** Composition, name, publication time, outfit revision and outfit count stay. The old preview is retired through the existing path, and its objects are deleted by the asset cleanup.
- **Targets cannot be mixed.** The reservation records its target; publishing requires the draft target and refreshing the publication target.
- **Bounded and visible.** Six previews per visit, one at a time, a failed outfit is skipped for the rest of the visit so one broken image cannot loop, and the screen says how many are being refreshed or could not be, with a retry. A stale preview stays marked outdated until it is replaced, so a failure never presents a wrong picture as current.
- **Deferred to sharing (§11).** For links that must not depend on the owner returning, ARCHITECTURE calls for a server-side renderer or a staged batch before the commit. Neither exists here; it is recorded as an open item rather than a silent gap.

## Risks

A garment image replaced on one device is drawn into previews only when the owner next opens the Outfits grid. Until then the grid shows the outdated mark.
