## Why

Links exist on the server (`share-links`); owners need to create, scope and revoke them from the app, and removing what a link shows must remove the link and say so first (docs/DATA_MODEL.md removal rules).

## What Changes

- A "Share links" panel on a published outfit's editor: a field picker (name and description on by default, tags, mood, occasion, seasons, garment names, brands and sizes each independent; the picture is always shown), expiry (never, 1, 7 or 30 days), a download-button preference, the warning that future values and future publications become visible, a list of links with status, and revocation behind a confirmation.
- The new link's address is shown once with a copy button, because only a digest is stored; a link can be revoked and replaced.
- The link cap is explained when reached.
- Lifecycle: when a publication is removed and not replaced in the same transaction (permanent garment deletion that empties it, restore rollback, outfit deletion), its links are removed at commit; republishing and preview refresh keep them. The deletion impact lists the live links that would stop working and the purge dialog shows the count, so the existing consent covers them and a link created after the preview stops the purge.

## Impact

Baseline requirements referenced: Revocation, Projection (sharing); deletion impact (lifecycle). New migration (constraint trigger and the replaced impact function), pgTAP with mutation checks, unit and e2e tests, strings in en, uk and fr.
