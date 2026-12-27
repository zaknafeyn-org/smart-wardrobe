## 1. Schema

- [x] 1.1 Create categories, subcategories, items, tags, locations and colors with owner-bound keys, normalized uniqueness, RLS and grants.
- [x] 1.2 Seed on membership creation, backfill existing members, keep seeding one-time.
- [x] 1.3 Add reorder and delete-with-reassignment functions and item-count helper.

## 2. Verification of data rules

- [x] 2.1 pgTAP: seeding, ownership, sibling names, reorder, deletion rules, isolation, suspension.
- [x] 2.2 REST integration tests for the same journeys through real Auth.

## 3. App

- [x] 3.1 Repositories, hooks and translated default-name resolver in en/uk/fr.
- [x] 3.2 Category management screen with add, rename, reset, reorder and removal with destination.
- [x] 3.3 Tags, locations and colors management screen.
- [x] 3.4 E2E journeys; full pipeline; evidence in docs/PROGRESS.md.
