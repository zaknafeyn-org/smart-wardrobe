## Why

Members need to show a published outfit to someone without an account, without exposing the wardrobe (docs/SECURITY.md Public links, ADR 0010). This change builds the server side and the public page; the owner's management screen follows in `manage-share-links`.

## What Changes

- `share_links` table: owner, outfit, SHA-256 digest of a secret generated in the owner's browser (the server never sees the secret), a field list from a fixed allowlist, download preference, optional expiry, revocation time. Owners read it through a column grant that excludes the digest; writes go through `create_share_link` and `revoke_share_link`. Only a published outfit can be shared; the live-link count is capped by the member's `max_links` and kept in `usage.active_links` by a trigger.
- Public read: `resolve_share` and `resolve_share_image` (service role only) recheck token, revocation, expiry, the owner's account status and the existence of a published version on every call. The projection is built key by key from the link's own field list. A preview that no longer matches the garments or renderer yields a refresh state and no bytes. Anonymous traffic is limited per client, per token and globally with counters in a table.
- Edge function `resolve-share`: POST only, token in the body, never in the URL; one identical answer for every unavailable link; no-store, no-referrer, noindex, nosniff and a restrictive CSP on every response; a response-key allowlist as a second lock; the picture is returned as bytes through the checked endpoint, never as a URL.
- Public page `/share#<secret>` outside the signed-in shell, with noindex and no-referrer meta tags, a blob-URL picture and an optional download button.

## Impact

Baseline requirements referenced: Projection, Revocation (sharing). New migration, generated types, pgTAP, unit and e2e tests. Production use needs the function deployed; nothing is deployed here.
