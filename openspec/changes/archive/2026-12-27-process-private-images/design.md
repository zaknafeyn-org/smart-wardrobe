## Context

ADR 0006 stores only optimized WebP plus a thumbnail. ADR 0004 puts privileged IO in Edge Functions and atomic changes in Postgres. ADR 0009 reserves capacity globally and per owner before writes. SECURITY.md lists the upload order and the limits (500 KiB main, 20 MiB source, 1536 and 384 px).

## Goals / Non-Goals

Goals: a correct, crash-safe single-item upload; capacity that cannot overcommit; deletion confirmed before capacity is freed. Non-goals: multi-file review, crop rectangle UI, image replacement and old-key cleanup (phase 6 and 9), admin reconciliation (phase 12), scheduling cleanup on hosted infrastructure.

## Decisions

- **WASM encoder.** WebKit returns PNG from `toBlob('image/webp')`, so the client encodes with `@jsquash/webp` (libwebp). The upload handler independently parses the WebP header and rejects anything else, so a client bug cannot store another format.
- **Handler order** (the crash tests follow this order): authenticate from the JWT, cap the body, parse RIFF/WEBP and dimensions and alpha from VP8/VP8L/VP8X, reserve, write immutable keys without upsert, verify both objects through the Storage API, finalize, return the item.
- **Reserve is the only gate.** `reserve_upload` locks the global row, then the owner usage row, checks item and byte limits including active reservations (user and global), applies a per-owner rate limit, and persists deterministic object keys derived from the reservation id before any write. Replay with the same operation key returns the existing reservation.
- **Reduced limits.** Implemented now: growth is blocked in an exceeded dimension and existing content is kept. Not implemented yet: allowing a non-positive delta (a smaller replacement) while over a limit; every request here adds one item and positive bytes, so that path arrives with image replacement in phase 6.
- **Fail closed.** `reserve_upload` and `finalize_upload` refuse (42501) when the owner's usage or quota row is missing, so a membership created by trusted SQL without `activate()` cannot bypass limits.
- **Reservation TTL.** The 15-minute lifetime must stay well above the function's wall-clock limit; that is what prevents a slow write from landing after cleanup has released the capacity. Raise it with the function limit, never lower it below.
- **Service-only functions.** Reserve, finalize, claim and release are executable by `service_role` only, so sizes and keys are never client-declared.
- **Finalize** inserts the asset and the item, moves reserved to stored, and marks the reservation committed in one transaction; a replay returns the existing item. An expired or released reservation cannot commit.
- **Cleanup.** `claim_expired_reservations` uses `FOR UPDATE SKIP LOCKED` with a lease; the function deletes objects through the Storage API, confirms absence, then calls `release_reservation`, which frees capacity. Until then capacity stays charged.
- **Storage.** A private `wardrobe` bucket (`image/webp` only, size-limited) with no client INSERT/UPDATE/DELETE policy and an owner-prefix SELECT policy that also requires active membership. Keys are `{owner}/{reservation}/main.webp` and `thumb.webp`; immutable.
- **Testability.** The orchestrator lives in pure TypeScript with injected storage and database clients so a crash can be injected at every step. The WebP parser is pure and fuzzed.
- **Fixtures** are generated at test time; the user's photos are never committed.

## Risks / Trade-offs

Storage and SQL share no transaction, so a crash between writes leaves staged objects; cleanup handles them and capacity stays charged until confirmed. A single global row serializes uploads, acceptable at this scale. Edge Function CPU and memory budgets are measured, not assumed. Real iPhone behavior is not claimed; WebKit via Playwright is.
