## Context

The import opens the archive, validates the manifest and shows a plan (row errors, needs, duplicates) before any write; rows then run through the same prepare-and-upload path as uploads, three at a time, with operation keys derived from the archive salt, the row and the source hash. See proposal.md for motivation. The pixel step, detection and adaptive tolerance already exist in the image-processing package and are reused unchanged.

## Goals / Non-Goals

**Goals**
- Imported photos get the same background treatment as uploads, with a preview and a way to opt out before any write.
- Retried rows stay duplicate-safe.

**Non-Goals**
- A per-row undo inside the import (an archive may hold 100 rows; the existing replace-image flow fixes single items afterwards).
- Changes to restore, export, the archive format or the manifest.

## Decisions

1. **Archive-wide switch with samples instead of a per-row review.** The import already has one review for the whole archive. Adding per-row previews for up to 100 photos would mean decoding and showing all of them before the import. Instead the review prepares up to three sample rows (the first importable rows with images) one after another and shows original beside result; the switch decides for all rows. Undo before the import is switching off and starting; undo afterwards is Replace image.
2. **On by default.** Matches uploads, where removal is offered automatically; the preview and the switch are what make that safe.
3. **Per-row outcome.** The row result stores the prepared background state (`removed`, `unavailable`, `transparent`, `present`) and the list shows a short label for removed and could-not-remove rows.
4. **Operation key includes the choice.** The key hashes the source hash together with whether removal was requested, so a retry after changing the switch is a new operation instead of replaying a different payload. A retry with the same switch reuses the key.
5. **Samples are never uploaded.** They are processed in the worker for display only and released when the review closes.

## Risks / Trade-offs

- Three samples can be unrepresentative of a mixed archive; the per-row result list shows what actually happened.
- Cutting adds worker time per row (about 0.1 s in the earlier measurements); import concurrency stays at three.
- Samples decode three extra images before the import; they are sequential and bounded by the existing extraction limits.

## Open Questions

None.
