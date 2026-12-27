## 1. Backend

- [ ] 1.1 Migration: attributes, joins, revision trigger, indexes, RLS and grants.
- [ ] 1.2 Functions: list_items, get_item, update_item, bulk_update.
- [ ] 1.3 pgTAP: filters, search escaping, sorts and cursors (tie-breaks), stale edits, bulk atomicity, isolation.
- [ ] 1.4 Integration: 150-item paging walk per sort vs one full query; mutation check on the id tie-breaker; plans at 150 and 1,000.

## 2. Client

- [ ] 2.1 Pure modules: filter serialization, selection reducer, cursor helpers; unit tests.
- [ ] 2.2 Hooks and repositories; per-user session store cleared on sign-out.
- [ ] 2.3 Grid with thumbnails, filters, sort, load more, archive view, detail, edit screen, favorites, bulk bar; strings in en/uk/fr.
- [ ] 2.4 Retire sample fixtures and port their e2e tests to real items.
- [ ] 2.5 E2E: 150-item acceptance (filter, load more, leave and return with selection and scroll), rapid filter changes, bulk actions, stale edit, identity hygiene.

## 3. Close

- [ ] 3.1 Pipeline, mutation checks, progress notes (deferred: usage filters and sorts, replacement, review, suggestions), archive.
