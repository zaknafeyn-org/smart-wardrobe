# PostgreSQL design

Use UUID primary keys, timestamptz in UTC, immutable owner IDs, server timestamps and integer revisions on mutable aggregates. Prefer relational references for lifecycle checks. Generate TypeScript types from migrations. Keep metadata JSON schema-versioned where used.

| Relation                           | Columns and invariants                                                                                                                     |
| ---------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------ |
| profiles, user_settings            | auth user ID, names, locale, theme, per-device columns, borders, card mode, batch size                                                     |
| memberships, roles                 | user ID, active/suspended/deleting, user/admin. Server-managed only                                                                        |
| allowlist, invitations             | normalized email, token digest, issued/expires/consumed/revoked times, issuer                                                              |
| quota_defaults, user_quotas, usage | default snapshot on activation, counts and bytes, revision. Track reserved separately                                                      |
| categories, subcategories          | owner, seed key or custom label, rank, child parent ID. Unique normalized sibling names                                                    |
| tags, locations, colors            | owner, display label, normalized key, optional palette key or hex for colors                                                               |
| clothing_items                     | owner, category, child?, asset, name?, size?, brand?, location?, seasons, notes?, favorite, archived_at?, revision                         |
| clothing_tags, clothing_colors     | owner and constrained item/value pair, unique membership                                                                                   |
| image_assets                       | owner, immutable object keys, dimensions, byte sizes, source and encoded hashes, revision, state                                           |
| outfits                            | owner, current published version?, current draft version?, revision. Count once even with two states                                       |
| outfit_versions                    | owner, outfit, kind, schema version, title, description, mood, occasion, seasons, favorite, ratio, background, preview key?, base revision |
| outfit_items, outfit_tags          | owner, version, garment and normalized frame/rotation/flip/z, or tag ID. Unique garment and z per version                                  |
| share_links                        | owner, outfit, unique token digest, field mask, allow_download, expiry?, revocation?, created time                                         |
| reservations, cleanup_jobs         | owner, unique operation key, object paths, reserved bytes/counts, state, expiry, retry record                                              |
| audit_events, global_limits        | restricted actor/action/target/time/limit deltas and capacity counters                                                                     |

Use composite foreign keys (owner,id), including (owner,parent,child) and (owner,outfit,version) to preclude foreign references. Check the nullable child with a separate required parent FK. Restrict destructive cascades to true dependents. Enforce layer count, publication name, active additions and minimum size in the transaction including reorder. Permit retaining an existing archived placement. Use uniqueness constraints and owner-scoped advisory or row locks for conflicting operations.

Index owner + archived state + sort key + ID, owner + parent + child, reverse garment-to-version lookup, normalized tags, pending jobs and token digests. Test query plans at 150 and 1,000 garments. Cursor includes the complete sort tuple and ID. Reset paging on filter changes. Count distinct published outfits, excluding drafts.

## Lifecycle transaction

1. Compute private impact across both versions, links and resulting empty sets. Return the observed revisions and impacted names.
2. On confirmed purge lock in stable order and compare the entire dependency set. Abort on change. Remove only matching layers and normalize stacking.
3. Delete a now-empty published outfit and its links only with explicit consent covering any surviving draft. If only a draft empties, discard that draft after confirmation. Delete empty draft-only records. Preserve all unaffected versions.
4. Commit new preview identities and queue obsolete object cleanup. Reclaim physical bytes only after confirmed removal. Keep jobs idempotent. Explicit outfit deletion follows the same link and preview rules.

## Migration order

Identity and admission first, then settings and dictionaries, assets and quota counters, garments, outfit versions and references, sharing, operations. Apply grants and RLS in each migration before exposure. Seed only synthetic accounts locally. Use additive changes, backfill, switch readers and defer destructive cleanup to a later verified release.
