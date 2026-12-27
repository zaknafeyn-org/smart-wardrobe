## Why

Admission exists (phase 2) but admins can only create and revoke invitations. Operating a private service for a few households needs admission, limits, roles and suspension from Profile, with an audit trail, and without admins ever seeing another wardrobe.

## What Changes

- Audited, admin-only server operations: add and remove allowlist entries, set one member's limits, set the defaults for new members, set the global ceiling, change a role, suspend and reactivate, list members with identifiers and usage counts only, read the audit history.
- Guards: no self-escalation, never zero active admins (concurrent demotions serialized), removing an allowlist entry never suspends an existing member.
- Profile admin screens for all of the above, including capacity warnings at 80% and 90% of the global ceiling and a copy-once invitation link.
- Suspension: sessions are removed and every private path (reads, writes, uploads, previews, public links) rejects the member on its next request, including with an access token that is still unexpired.

## Impact

Baseline requirements referenced: Administration, Role integrity, Session teardown, Isolation, Reduced limits. New migration, pgTAP with mutation checks, unit and e2e tests, strings in en, uk and fr.
