## Decisions

- **Only archived garments.** Permanent removal is offered from the archive. An active garment is `not_archived`. Because new placements of archived garments are refused (except in outfits that already use them), no new reference can appear between preview and purge for the common path; the compare below covers the rest.
- **Impact is the confirmation token.** `deletion_impact` returns the garment's revision and, per affected outfit, the outfit revision, both versions' layer counts and what remains, and the outcome. `purge_item` locks global capacity, usage, the garment and the affected outfits in id order, recomputes the same document and compares it as a whole. A saved draft, a published outfit, an edit of the garment or a different outfit set changes it and the purge stops with `impact_changed`; the screen reads the impact again and asks again.
- **Empty publication with a surviving draft.** The publication is removed (its preview retired, `outfit_count` reduced) and the outfit stays as a draft with its remaining layers. This follows "preserve all unaffected versions" and loses no work; the consent dialog names the draft that stays. An outfit with nothing left in any version is deleted. An emptied draft beside a surviving publication is discarded; the publication keeps its layers (minus the garment's) and its other layers close up.
- **Revisions and recovery.** Every changed outfit gets a new revision, so an editor open on it receives `stale` on its next save and offers recovery instead of overwriting.
- **Accounting.** The owner's item count and bytes drop at once (as for a replacement); the image becomes `pending_delete` and shared bytes are released only when the existing cleanup confirms the objects are gone. The shared item slot is freed at once. Retired previews follow the existing preview retirement.
- **Replay.** `purge_ops` keeps the first answer per operation key (looked up after the account lock, so overlapping retries wait); a key used for another garment is `operation_conflict`.
- **Links.** Sharing arrives with §11. The impact has an always-empty `links` list so the contract is stable, and no revocation is attempted.

## Risks

Removal is irreversible once confirmed. The compare-and-lock design and the explicit checkbox are the guard; backups and import/export (Phase 10) are the recovery path for deliberate mistakes.
