## Why

A backup is only useful if it can be restored (docs/IMPORT_EXPORT.md, baseline Portability requirement). Phase 10 acceptance: a round trip to a second account with editable placements, archived references and no copied permissions or public links.

## What Changes

- Restore screen under Profile: pick a backup ZIP; it is opened and fully validated in a worker (archive safety, `backup.json` schema and references, asset hashes against the backup's own checksums) before any record changes. An unsupported version is refused first.
- Review step: counts, conflicts with names the account already has (reuse the existing entry, or add the backup's under a "(restored)" name), an opt-in to replace display preferences, and a preflight of the whole graph against the account's item, storage and outfit room.
- Restore runs as a server-side job scoped to the owner and the backup's hash, with a persisted map from backup-local ids to new ids. Order: dictionaries, garments (each uploaded through the normal upload path so quotas, hashing and thumbnails apply), outfit versions, settings. Every step is idempotent, so an interrupted restore resumes without duplicates.
- Removal of an unfinished or finished restore, after confirmation, deletes only records that job created.
- New database objects: `restore_jobs`, `restore_map` (select-only for the owner) and SECURITY DEFINER functions `restore_begin`, `restore_dictionaries`, `restore_garment`, `restore_outfit`, `restore_settings`, `restore_finish`, `restore_rollback`.

## Impact

Baseline requirements referenced: Portability, Garment archived behaviour, Outfit publication, Quotas. Default from the plan: records are added with new ids; nothing existing is overwritten. Identity, roles, tokens, links, invitations, audit data and quotas are not in a backup and are never written. Previews are not restored; a restored published outfit reads as outdated and is redrawn by the owner's browser (phase 9).
