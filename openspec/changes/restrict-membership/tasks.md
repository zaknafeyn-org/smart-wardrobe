## 1. Schema and policies

- [x] 1.1 Create membership, profile, settings, allowlist, invitation, quota snapshot and audit tables with RLS and explicit grants.
- [x] 1.2 Add private helpers, the before-user-created hook and session teardown trigger.

## 2. Operations

- [x] 2.1 Implement `activate`, `create_invitation` and `revoke_invitation`.
- [x] 2.2 Seed the synthetic operator allowlist and add local test identity fixtures.

## 3. Verification

- [x] 3.1 pgTAP negative tests for anonymous, pending, active, suspended and admin principals.
- [x] 3.2 Integration tests over REST: unlisted signup rejected, concurrent redemption yields one membership, self-promotion denied.
- [x] 3.3 Regenerate types, run the full pipeline and record evidence in docs/PROGRESS.md.
