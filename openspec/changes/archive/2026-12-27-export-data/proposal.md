## Why

Members must be able to take their wardrobe out: garments that can be imported again, the rendered outfit pictures, and a full backup with editable compositions (docs/IMPORT_EXPORT.md, baseline Portability requirement).

## What Changes

- Garment ZIP: `manifest.csv` in the importable contract plus `images/` with the optimized images, active garments only, split into numbered groups of 100, with spreadsheet formula text escaped by the documented reversible leading-apostrophe convention.
- Rendered outfit ZIP: the published outfits' preview pictures under collision-safe names plus a manifest; drafts excluded; outdated previews are marked.
- Full backup ZIP: `backup.json` (format `smart-wardrobe`, version 1) with settings, dictionaries, assets, archived and active garments and the published and draft version of every outfit, `assets/<asset-id>.webp` and `checksums.txt`; no identity, roles, tokens, links, invitations, audit data, quotas or storage URLs. A shared Zod schema validates it before writing and, in the next change, before restore.
- An Export screen under Profile builds each ZIP in a worker and offers the files for download.

## Impact

Baseline requirement referenced: Portability (transfer). No database change: exports read through the existing member-scoped reads and download the stored optimized images. Restore is the next change (`restore-backup`).
