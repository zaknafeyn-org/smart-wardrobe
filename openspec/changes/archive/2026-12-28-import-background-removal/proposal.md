## Why

Background removal was added for uploads and image replacement, but ZIP import still stores photos with their backgrounds. Importing a large set of catalog photos is the common way to fill a wardrobe, so those garments would again hide the layers below them in an outfit. The earlier change recorded this as a spec gap.

## What Changes

- The import review (before any write) shows whether the archive's photos have a plain background and previews the removal on a few sample photos, original beside result.
- One archive-wide switch, on by default, removes plain backgrounds from photos that have one. Switching it off imports every photo as it is. The choice is made before the import starts, so undo is untick-and-start; nothing is written until then.
- Photos that are already transparent are left alone; photos whose background cannot be separated import unchanged. The result list tells, per row, whether the background was removed, kept or could not be removed.
- Imported items are cut the same way as uploads, so a garment is already without a background when added to an outfit. A cut can still be replaced later with the existing replace-image flow.
- Restore is unchanged.

## Capabilities

### New Capabilities

None.

### Modified Capabilities

- `transfer`: adds background handling to the import review and result. Existing "Import", "Garment archives are read safely", "Imports are retryable row by row" requirements are referenced, not restated. The `images` requirements for detection and removal are reused, not restated.

## Impact

`apps/web/src/features/import` (review samples, switch, per-row outcome, operation key), locale strings (en, uk, fr), tests. No database, storage or function change and no new dependency.
