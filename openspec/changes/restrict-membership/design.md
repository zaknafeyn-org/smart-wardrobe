## Context

ADR 0005 and docs/SECURITY.md define the access matrix: anonymous, pending (authenticated, no membership), active owner, admin, suspended or deleting. `docs/DATA_MODEL.md` lists the relations. Phase 1 left only `app_meta`.

## Goals / Non-Goals

Goals: gate admission, make activation atomic and idempotent, make roles and status server-managed, and prove isolation with direct-SQL and REST negative tests. Non-goals: admin UI (phase 12), account deletion (phase 12), category seeding (phase 4), quota enforcement (phase 5), Google OAuth wiring (manual round trip before release).

## Decisions

- **Roles live on `memberships`** (`role`, `status`) instead of a separate roles table; one row per user keeps role changes and suspension atomic. Authenticated clients get no INSERT/UPDATE/DELETE grant on it.
- **Helpers in a `private` schema** (not exposed by the API): `normalize_email` (trim, lowercase; aliases and dots preserved), `is_active_member`, `is_admin`, `teardown_sessions`.
- **`public.activate(token text default null)`** is SECURITY DEFINER with `search_path = ''`, executable only by `authenticated`. It takes a per-user advisory transaction lock, returns the existing membership on replay, otherwise admits by allowlist or by locking and consuming a matching invitation, then inserts membership, profile, settings, quota snapshot and usage. Failures use one stable error, `admission_denied`, whatever the reason.
- **Verified email only:** activation requires `email_confirmed_at`. Google-only provider configuration is a deployment setting (hosted dashboard); local config keeps email sign-up solely so tests can create synthetic identities.
- **Before-user-created hook** `public.hook_before_user_created` (execute: `supabase_auth_admin` only) rejects emails neither allowlisted nor holding an open invitation. Activation independently re-checks, so a pending Auth identity never implies membership.
- **Tokens:** 32 random bytes, hex encoded, SHA-256 digest stored, seven-day expiry, shown once to the admin who copies it manually.
- **Bootstrap admin:** `allowlist.initial_role`. The local seed lists a synthetic operator as admin; production gets the operator row through trusted SQL, documented in docs/SECURITY.md.
- **Admins and privacy:** admins may read quotas, usage and invitation metadata, but no policy lets them read other users' profiles or settings.
- **Session teardown:** a trigger on `memberships` deletes the user's `auth.sessions` when status leaves `active`; RLS also fails closed on the next request because every policy checks active membership.

## Risks / Trade-offs

SECURITY DEFINER functions widen the attack surface, so each is pinned and tested by calling it as every principal. Deleting `auth.sessions` rows depends on GoTrue internals and is covered by a test that must be re-run on CLI upgrades. Allowlist-by-email trusts the provider's verified email.
