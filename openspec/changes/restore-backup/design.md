## Context

`backup.json` v1 uses backup-local ids. The account that restores may already hold garments, categories and labels. Restoring must not depend on ids from the source account, must be safe to repeat after a crash, and must never touch records it did not create.

## Decisions

- **Job and map.** `restore_begin(hash)` opens (or returns) one open job per owner and backup hash. `restore_map(job, kind, local_id, new_id, created)` records every mapped or created record. A restart with the same file finds the same job and skips what is recorded. The map is owner-scoped by foreign key and RLS.
- **Dictionaries are explicit.** Seeded categories match by seed key, everything else by normalized name. A match is offered to the member, who chooses to reuse it (recorded `created = false`) or add the backup's entry under "<name> (restored)". Nothing is merged silently; an unmapped name that exists is a `duplicate_name` conflict.
- **Garments go through the upload path.** The picture is uploaded with the existing `upload-image` function (quotas, reservation, thumbnail, hash) using an operation key derived from job and garment, so a retry replays and returns the same item. `restore_garment` then adopts that item: only an item created after the job began and not already mapped can be adopted, which makes it impossible to overwrite an existing garment. Attributes are applied with `update_item`; archived garments are archived after.
- **Archived references.** `save_draft` refuses an archived garment in a new placement. `restore_outfit` inserts placements for garments in this job's map, which is a verified restored relationship, so archived garments stay referenced exactly as in the backup.
- **Outfits.** Created with new ids, both versions, `published_at` kept; no preview is restored, so the published version reads as outdated. The published count and outfit limit are checked inside the function.
- **Settings.** Replaced only when the member opts in.
- **Removal.** `restore_rollback` removes outfits the job created, garments it created that no other outfit uses (through the existing purge), and dictionary entries it created that nothing uses; whatever is kept is counted and reported. Mapped, pre-existing entries are never touched.
- **Preflight.** Garments, bytes (+10% for thumbnails) and outfits are compared with the account's room before the first write; the server still enforces every limit per step.
- **Integrity.** The ZIP reader refuses unsafe archives; `backup.json` must match `checksums.txt` when present; each asset is checked for WebP signature, size and SHA-256 before it is used.
- Garments without a picture in the backup cannot be created through the upload path; they and the outfits that use them are skipped and reported.

## Risks

A restore of a very large backup holds the ZIP in memory in the worker. A finished restore can be run again and will add the records a second time (new ids by design).
