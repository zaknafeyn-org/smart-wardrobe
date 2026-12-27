## 1. Backend

- [x] 1.1 Migration: reservation and asset columns, reserve_replacement, finalize_replacement, claim_pending_assets, release_asset.
- [x] 1.2 Shared upload module and handler accept an item id; cleanup handler also deletes old assets.
- [x] 1.3 pgTAP: id unchanged, byte accounting, smaller over limit succeeds, larger fails, global ceiling, stale conflict, foreign item, pending asset release.
- [x] 1.4 Integration: concurrent replacements, crash after finalize before old-key deletion, HTTP replace against the real functions.

## 2. Client

- [x] 2.1 Database client replaceItemImage; strings en/uk/fr.
- [x] 2.2 Replace image on the edit screen with the shared processing and error reasons.
- [x] 2.3 E2E: item id preserved, new image shown, old objects removed, limit errors.

## 3. Close

- [x] 3.1 Pipeline, mutation checks, progress notes, archive.
