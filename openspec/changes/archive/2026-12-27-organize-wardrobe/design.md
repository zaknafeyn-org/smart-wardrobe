## Context

PRODUCT_SPEC seeds 10 parents and 41 children and forbids reseeding removed defaults. DATA_MODEL requires composite owner-bound foreign keys, a separate required parent FK for the nullable child, unique normalized sibling names and transactional invariants. ADR 0011 keeps default labels as translation keys and custom names as stored overrides.

## Goals / Non-Goals

Goals: seed once, constrain ownership in the schema, make delete and reorder atomic, manage dictionaries. Non-goals: image or item write paths (phases 5-6), tag and color join tables (phase 6), drag-and-drop (deferred), translated default-name clash checks in SQL.

## Decisions

- **Seeded rows store a `seed_key`, not text.** `label` is NULL until renamed; clearing it restores the translated default. Translations live only in locale JSON (ADR 0011), so SQL cannot see default names.
- **Sibling uniqueness** is enforced in SQL for stored labels (`lower`, trimmed, whitespace-collapsed, per owner and per parent). A custom name equal to a *translated default* sibling is blocked by the UI form using the active locale's names; this is a documented UI-level limit.
- **Seed trigger:** an AFTER INSERT trigger on `memberships` seeds through `private.seed_taxonomy`, guarded by `memberships.taxonomy_seeded_at` so repeats and re-activation never restore deleted defaults. A migration backfills existing members.
- **Ownership:** every table has `owner`; `categories` and `subcategories` expose `unique (owner, id)`; items reference `(owner, category_id)` and `(owner, category_id, subcategory_id)` (the second matches nothing when the child is NULL, and the required parent FK covers that case). Foreign references fail with 23503.
- **Writes:** clients may insert and rename (label only) under RLS; `seed_key`, owner, parent and rank are not client-writable. Rank is assigned by trigger on insert and rewritten only by `reorder_*`.
- **Functions** (SECURITY DEFINER, pinned search_path, active-member check, one advisory lock per owner for taxonomy): `reorder_categories`, `reorder_subcategories` (the submitted list must equal the current id set or `stale_order`), `delete_category` and `delete_subcategory` (items present and no destination raise `destination_required`; active and archived items move together; child removal allows parent-only placement; destinations must be owned and consistent). No client DELETE grant on taxonomy tables.
- **Dictionaries:** `tags`, `locations`, `colors` with generated normalized key and unique per owner; colors carry an optional `#RRGGBB`. Plain RLS CRUD; phase 6 adds join tables with cascade rules. Common translated colors remain UI constants.
- **UI:** Profile sub-routes `/profile/categories` and `/profile/dictionaries`; components call hooks only. Order changes use up/down buttons plus an aria-live announcement.

## Risks / Trade-offs

Items cannot be created by clients yet, so move behavior is proven with SQL fixtures and not through the app. The advisory-lock-per-owner serializes taxonomy edits, which is fine at this scale. Deleting a tag in use becomes a lifecycle concern in phase 6.
