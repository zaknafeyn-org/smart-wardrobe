## 1. Database

- [x] 1.1 Constraint trigger: links go with a publication that is not replaced
- [x] 1.2 `deletion_impact` lists live links of outfits that lose their publication
- [x] 1.3 pgTAP incl. mutation checks (immediate trigger, missing existence check, revoked counted, every outfit listed)

## 2. App

- [x] 2.1 Hook and panel: field picker, expiry, download, one-time address and copy, list, confirmed revocation, cap message
- [x] 2.2 Editor integration for published outfits; purge dialog shows the count
- [x] 2.3 Strings en, uk, fr; unit tests

## 3. Verify

- [x] 3.1 e2e: two links made in the UI with different fields, revocation, cap, republish keeps the link, purge removes links
- [x] 3.2 Full pipeline, PROGRESS, archive
