## 1. Backend

- [x] 1.1 Migration: attributes, joins, revision trigger, indexes, RLS and grants.
- [x] 1.2 Functions: list_items, get_item, update_item, bulk_update.
- [x] 1.3 pgTAP: filters, search escaping, sorts and cursors (tie-breaks), stale edits, bulk atomicity, isolation.
- [x] 1.4 Integration: 150-item paging walk per sort vs one full query; mutation check on the id tie-breaker; plans at 150 and 1,000.

## 2. Client

- [x] 2.1 Pure modules: filter serialization, selection reducer, cursor helpers; unit tests.
- [x] 2.2 Hooks and repositories; per-user session store cleared on sign-out.
- [x] 2.3 Grid with thumbnails, filters, sort, load more, archive view, detail, edit screen, favorites, bulk bar; strings in en/uk/fr.
- [x] 2.4 Retire sample fixtures and port their e2e tests to real items.
- [x] 2.5 E2E: 150-item acceptance (filter, load more, leave and return with selection and scroll), rapid filter changes, bulk actions, stale edit, identity hygiene.

## 3. Close

- [x] 3.1 Pipeline, mutation checks, progress notes (deferred: usage filters and sorts, replacement, review, suggestions), archive.
