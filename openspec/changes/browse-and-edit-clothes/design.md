## Context

DATA_MODEL lists the garment fields and requires cursors containing the full sort tuple and id, filters that reset paging, and tested query plans at 150 and 1,000 items. PRODUCT_SPEC: OR within a filter group, AND between groups, archive as a separate view, deterministic id tie-breakers, no manual ordering.

## Goals / Non-Goals

Goals: correct filtering and stable paging, transactional edits, safe bulk operations, session-persistent grid state. Non-goals: usage filters and sorts (no outfits yet), image replacement and multi-file review (next change), tag-in-use deletion warnings (phase 6b/9).

## Decisions

- **Writes are RPCs.** An edit touches the item plus tag and color joins, which PostgREST cannot do atomically. `update_item(id, expected_revision, patch)` raises `stale` on a mismatch; `bulk_update(ids, op)` locks the rows, requires every id to be owned and distinct (else `not_found`, nothing changes), and supports archive, restore, category with child, location, seasons, favorite, add and remove tags (removing one tag deletes only that tag's joins).
- **Revision trigger.** A BEFORE UPDATE trigger sets `updated_at` and bumps `revision`, so every write path (edit, bulk, taxonomy reassignment, later image replacement) feeds the "newest updated" sort.
- **Colors** are either a custom `color_id` or a `palette_key` from a fixed list (translated in the UI); a check requires exactly one. Filters match either kind.
- **Location** uses `ON DELETE SET NULL (location_id)` so the owner column in the composite key is never nulled.
- **`list_items`** is SECURITY INVOKER so RLS applies. Dynamic SQL assembles only fixed fragments; user values are bound parameters. Search escapes `\`, `%`, `_` and uses ILIKE over name, brand, notes and tag labels. Name sort uses a generated NOT NULL key (unnamed sorts first ascending) so row comparison never meets NULL. The cursor is the sort key as text plus the id; the server returns the key as text and the client treats it as opaque (never parsed through `Date`, which would drop microseconds). It fetches `limit + 1` to know whether more exist.
- **Indexes** are partial per sort for the active view plus one for the archive.
- **Client state.** A per-user store holds filters, sort, selection and scroll and is cleared on sign-out. Queries are keyed by user, filters and sort, and pass the abort signal, so a superseded filter can never append its pages. Filter serialization, cursor handling and the selection reducer are pure modules with unit tests.

## Risks / Trade-offs

The default 200-item quota makes plans trivially cheap; plans at 150 and 1,000 are recorded anyway. Deleting a tag removes it from items without warning until a later change. Unnamed items sort before named ones ascending.
