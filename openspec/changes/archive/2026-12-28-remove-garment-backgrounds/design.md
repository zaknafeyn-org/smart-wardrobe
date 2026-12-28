## Context

The image worker already decodes upright pixels, applies an ordered list of edits (`crop`, `turns`, `flip`, `trim`), encodes WebP plus thumbnail and reports `sourceOpaque` for the opaque-photo warning (see `packages/image-processing/src/process.ts`). The review screen and the replace-image screen both call that pipeline. The upload handler already verifies WebP and alpha. Of the owner's 81 sample photos, none has alpha and about 75 have a near-white border; about five are not studio shots (coloured or textured backgrounds, a phone screenshot). See proposal.md for motivation.

## Goals / Non-Goals

**Goals**
- Transparent garments from ordinary plain-background photos, with no download, no network and no paid service.
- One shared pure step used by upload review and replacement, with preview and per-row undo.

**Non-Goals**
- A segmentation model for busy backgrounds (Phase 15, flag off).
- Editing the stored image after upload beyond the existing replace flow.
- Changing the outfit editor, previews, sharing or export.

## Decisions

1. **Plain-background removal by border flood fill.** Estimate the background colour from the image border (median of border pixels). Accept only if enough of the border is within a small colour distance of it. Flood fill from every border pixel over pixels within a tolerance of that colour, then turn the filled region transparent. Interior pixels not connected to the border stay, so a white print on a shirt or a hole between straps is kept (a hole that is connected to the border is removed). Edges get a one-pixel soft alpha ramp and colour decontamination to avoid a white halo.
   *Alternatives:* a segmentation model (rejected for now: size, memory, licence, a major architectural step; stays Phase 15); a multiply blend at draw time (rejected: wrong for light garments over dark ones and needs the same rule in share and export); global colour keying (rejected: removes matching colours inside the garment).
2. **Detect first.** "Already transparent" means at least 90% of border pixels have alpha below 16. This is stricter than the existing any-pixel `hasTransparency` check, which a stray soft pixel would satisfy. Detection and removal are pure functions on `Rgba`, unit-testable without a DOM and run in the existing worker.
3. **Edit order.** Removal runs after crop, quarter turns and flip, and before trim, so the border it examines is the border of the image that will be stored. Trimming transparent margins stays optional and then fits the cutout tightly.
4. **Result of the offer.** Three outcomes per row: `kept` (default when removal succeeded), `undone` (original pixels), `unavailable` (background not uniform enough; image unchanged with a message). The person can still upload in every case. The choice is per row, kept while the row exists, and applies to replacement too.
5. **Preview.** Show original and result side by side, the result over a neutral checkerboard so transparency is visible, plus an undo toggle. Previews use the downsampled copy already made for the review.
6. **Safety valve.** If more than 99% of the image would become transparent (nothing recognisable is left), or less than 1% would, treat it as `unavailable` rather than storing an empty or unchanged cutout. The upper bound is deliberately loose: small items such as jewellery or socks can fill only a few percent of a photo.
7. **Privacy.** All pixels stay in the browser; the original is still hashed for duplicate hints and discarded.

## Risks / Trade-offs

- A white garment on a white background loses edge detail or gets ragged edges. Undo and "upload with background" cover it; quality is judged on generated fixtures and then on the owner's real photos on a phone.
- Gradient or shadowed studio backgrounds can leave a halo or a grey patch; tolerance is a single conservative default, no user slider in this change.
- Photos with a drop shadow keep the shadow as a dark region. Accepted for the first version.
- Large photos on low-memory phones: as first written this step ran on the full decoded image. As built it runs in the worker on a copy already downscaled to the stored size (at most 1536 px on the long side), so its extra buffers are bounded by that size, not by the source photo. The before-picture is a small WebP made by the worker, not the full file. Verify on a real phone.
- As built, the border tolerance adapts to the photo (a tight bound for a clean wall so a pale garment survives, up to a loose bound for a noisy JPEG wall), instead of the single conservative default first described.
- Previously uploaded garments keep their backgrounds; they are fixed through the existing replace-image flow.

## Open Questions

None blocking. Whether a tolerance control is worth adding is deferred until real photos are tried on a phone.
