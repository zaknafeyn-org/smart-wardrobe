## Decisions

- **Local ids.** The backup uses short backup-local ids (`g1`, `c3`, ...), never database ids, so a file reveals nothing about the account and restore always allocates new ids.
- **One schema, two uses.** `backup-schema.ts` defines the format once. Export validates what it built before writing a byte; restore will validate what it read before touching data. Unsupported versions are detected first, on the two header fields alone, so a future format never fails with a confusing field error.
- **Cross-reference checks.** Beyond field shapes the validator checks unique ids per collection, that every reference resolves (category, subcategory with its parent, location, tag, color, asset, garment in a composition), asset paths equal `assets/<id>.webp`, hashes are SHA-256 hex, compositions satisfy the same frame rules as the domain (centres in the frame, positive sizes, contiguous stacking from zero, no repeated garment, at most 30 layers) and every outfit has at least one version.
- **Portable names.** Seeded categories export under their canonical English names so a file imported into another language still matches; custom labels export as typed. Seasons export as `all` when all four are present.
- **Garment groups.** A group is a complete importable ZIP of at most 100 garments (the import cap), numbered `1-of-N`.
- **No thumbnails or previews in the backup.** They are regenerated; the backup holds the optimized main image of each asset only.
- **Archived items.** Only the full backup includes archived garments, so active-only CSV import stays honest ("creating active items").
- **Building in a worker.** Zipping holds every file in memory; it runs in the transfer worker, images are fetched three at a time.

## Risks

Memory for a full backup of thousands of images on a phone is untested on a device. The export reads outfits one by one, so very large outfit collections take time.
