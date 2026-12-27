## Why

Possession of a Google account must grant no wardrobe rights (ADR 0005). Phase 2 builds the membership gate every later private table depends on.

## What Changes

- Tables for profiles, user settings, memberships (role and status), allowlist, invitations, quota defaults, per-user quota and usage snapshots and audit events, all with RLS and explicit grants.
- Before-user-created Auth hook that admits only allowlisted or invited emails.
- `activate` RPC: one atomic, idempotent onboarding transaction that consumes an invitation and provisions profile, settings, quota and usage exactly once.
- Admin-only invitation creation and revocation with seven-day, single-use, digest-stored tokens; operator allowlist seed.
- Session teardown when a membership leaves the active state.
- Synthetic local test identities and negative tests for unlisted, pending, suspended and admin principals.

## Capabilities

### New Capabilities

None.

### Modified Capabilities

- `access` — adds role-integrity and session-teardown requirements. Existing Admission and Isolation requirements are implemented by this change, not altered.

## Impact

New migration, seed, pgTAP and integration tests, regenerated types. Starter categories are not seeded here: activation gains that step in phase 4. No Google client secrets, deployment or production data.
