## Why

Phase 10 needs members to bring an existing wardrobe in without typing every garment. docs/IMPORT_EXPORT.md fixes the garment ZIP contract (manifest.csv plus images/); the baseline `transfer` spec requires validation, a preview and row-level outcomes before anything is written.

## What Changes

- A new pure package `@smart-wardrobe/transfer` reads the garment ZIP and manifest in a worker: safe archive reading with hard limits, CSV parsing, multi-value decoding, label matching, a dry-run plan.
- An Import screen under Profile: choose a ZIP, review invalid rows, new categories, subcategories, tags, locations and colors needing approval, duplicates (Skip or Keep), quota estimates and unreferenced images, then import with at most three concurrent uploads, a persistent operation key per row, retry of failed rows only and a downloadable `errors.csv`.
- No database change: rows use the existing upload function, `update_item` and dictionary writes, so server limits stay authoritative.

## Impact

Baseline requirements referenced: Import (transfer), Item images are private and capped (images), Quotas (capacity). New requirements: safe archive reading, label matching and approvals, row-level resumable commit. Multi-image upload without a ZIP sharing this review screen is not part of this slice and is recorded in PROGRESS.
