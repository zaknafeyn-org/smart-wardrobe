## 1. Database

- [x] 1.1 `share_links`, column grants, RLS, live count and usage trigger
- [x] 1.2 create/revoke functions, published-only, link cap
- [x] 1.3 Throttle, `share_target`, `resolve_share`, `resolve_share_image` (service role only)
- [x] 1.4 pgTAP incl. mutation checks (field mask, draft, revocation, stale preview, owner status); generated types

## 2. Endpoint and page

- [x] 2.1 Shared handler and `resolve-share` function, config entry
- [x] 2.2 Database wrappers (secret, digest, create, list, revoke, open)
- [x] 2.3 Public `/share` route outside the shell, strings en/uk/fr

## 3. Verify

- [x] 3.1 Unit tests for the handler and wrappers
- [x] 3.2 e2e in anonymous contexts: different fields, drafts private, no identifiers, identical unavailable answers, revocation, refresh state then new render
- [x] 3.3 Full pipeline, PROGRESS, archive
