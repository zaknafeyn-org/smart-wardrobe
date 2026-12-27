# Access and capacity controls

## Access matrix

| Principal                        | Allowed                                                                                        | Denied                                                  |
| -------------------------------- | ---------------------------------------------------------------------------------------------- | ------------------------------------------------------- |
| Anonymous                        | Redeem public token through limited endpoint, initiate OAuth                                   | Direct database reads, object listing and source images |
| Authenticated without membership | Complete verified admission                                                                    | All wardrobe, storage and administration operations     |
| Active owner                     | Own permitted records and assets                                                               | Foreign references, quota counters, role changes        |
| App administrator                | Own wardrobe plus account identifiers, aggregate counts, quotas, invites, suspension and roles | Other users' private items, previews, tags and outfits  |
| Suspended or deleting            | Sign-out and support path                                                                      | All private operations and sharing                      |
| Privileged worker                | Narrow validated operations                                                                    | Arbitrary caller-selected SQL, paths or identities      |

Enable RLS and explicit grants for every exposed table and private storage bucket. Apply USING and WITH CHECK to reads and writes. Derive actor from verified auth. Check active membership on every operation. Use invoker functions by default. Restrict definer functions to specific callers, fix search_path and qualify relations. Do not trust editable user metadata or expose privileged secrets. Test direct REST, RPC and object access bypassing the UI. Infrastructure operators with service credentials are a separate trust boundary.

## Admission

Enable Google only and allow exact callback origins. Gate identity creation using a before-user-created hook checking allowlist or an eligible email invitation. Verify plan availability. Independently enforce membership after callback, even if a pending Auth identity exists. Compare verified normalized emails, preserving aliases. Use high-entropy single-use tokens, store digests, expire after seven days and support cancellation. Carry the token through OAuth in tab-scoped temporary storage and erase after redemption. Lock and consume with membership creation. Manual copy only. Bootstrap first admin through trusted SQL after checking verified identity. Audit role changes, avoid losing the last admin and block self-escalation.

## Public links

Use independently generated random 32-byte secrets and store digests. Put secrets in URL fragments, submit via POST and redact logs. Serve image bytes through the checked endpoint. No durable object URL. Use no-store, no-referrer, noindex, restrictive CSP and rate limits. No third-party analytics on token routes. Return the same unavailable response on invalid, revoked, expired and deleted links. Check current suspension and publication on every request. Revocation prevents future retrieval. It cannot recall downloaded copies.

Default image, name and description. Let each link enable or hide name, description, tags, mood, occasion, seasons, garment names, brands and sizes independently. Always exclude email, storage locations, notes, identifiers and original files. Use a strict allowlist response DTO. Warn that future values of enabled fields and future published images become visible. Optional expiry and download button per link. Hiding download is only a UI preference.

## Upload protocol

1. Disable direct client writes and upserts. Receive optimized image and thumbnail through a bounded authenticated handler. Verify actual byte counts, image signature, dimensions and decodability. Reject excessive input before expensive processing. Restrict MIME, keys and per-account rate.
2. Lock global then user counters, check idempotency, item count, full physical staging bytes and net personal delta. Include active reservations. Reserve before writing immutable private paths.
3. Verify stored objects, commit metadata and counters together and enqueue old keys. On failure retain a cleanup claim. Expiration starts reconciliation. Confirm removal through Storage API before freeing physical capacity. Reconcile inventory on a schedule and on admin demand.
4. Count archived garments indefinitely. Block increases in exceeded dimensions after quota reductions while allowing reads, edits, smaller replacements and deletion. Profile defaults apply to future users only.

## Initial limits

| Resource                               | Limit                                                                                 |
| -------------------------------------- | ------------------------------------------------------------------------------------- |
| Garments, image plus thumbnail storage | 200 and 50 MiB per owner                                                              |
| Outfits, active links                  | 200 and 20 per owner                                                                  |
| Source, optimized main                 | 20 MiB and 500 KiB                                                                    |
| Longest sides in px                    | Main 1536, thumbnail 384, preview 768, export 2048                                    |
| Concurrent uploads, import batch       | 3 and 100                                                                             |
| Global ceiling                         | Proposed 850,000,000 bytes for a dedicated 1 GB allowance. Subtract other usage first |

Count previews separately against the global ceiling. Warn at 80% and 90% of configured capacity. Reject writes that would exceed it. At 150 items × 200 KiB plus 25 KiB thumbnails and 100 previews × 80 KiB, one example account uses 42,752,000 bytes. Nineteen such accounts fit under the proposed ceiling before staging overhead. This is an illustration, not guaranteed availability. Measure actual files, egress, function calls and DB use. Report dashboard-only metrics with a timestamp if no safe API exists. Limit anonymous traffic and pause new admissions when necessary. Never enable billing automatically.

## Account deletion

Require fresh authentication and explicit irreversible-action confirmation. Revoke links and membership first. Stop uploads, clean objects through the Storage API, remove dependent records, then remove the Auth user. Resume failed steps with an opaque job ID. Minimize retained audit data. Test cancellation before commit and failures after revocation.

As built (phase 12b): fresh means a sign-in in the last five minutes, read by the function from the token's `amr` claim, plus the typed account email. The membership status `deleting` is the resume key, so no separate job ID is needed: the scheduled cleanup claims such accounts under a lease and repeats the steps. Deleting also removes the email from the allowlist, invitation rows and audit targets, so re-admission needs an admin. The membership row stays until the identity is deleted, which is what lets the cleanup resume an interrupted deletion. The sole active admin is refused. Audit rows keep only the user id.

References for implementation review are [Supabase RLS](https://supabase.com/docs/guides/database/postgres/row-level-security), [Storage access](https://supabase.com/docs/guides/storage/security/access-control) and [admission hooks](https://supabase.com/docs/guides/auth/auth-hooks/before-user-created-hook).

## Operator bootstrap and local identities

Local seed lists `operator@example.test` (admin) and `member@example.test` in the allowlist. For production, after the operator's Google email is verified, run once through trusted SQL (SQL editor with the owner role, never from a client): `insert into public.allowlist (email_normalized, initial_role) values ('<operator email, lowercase>', 'admin');`. The first sign-in then activates as admin. Role changes and suspension thereafter happen only through audited server functions (phase 12). Enable only the Google provider and register the `before_user_created` hook `public.hook_before_user_created` in the hosted Auth settings; local `supabase/config.jsonc` keeps email sign-up solely so synthetic test identities can exist.
