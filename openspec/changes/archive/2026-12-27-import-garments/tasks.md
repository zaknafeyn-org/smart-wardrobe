## 1. Package

- [x] 1.1 `@smart-wardrobe/transfer` with import boundaries (pure, no framework, no other workspace package)
- [x] 1.2 CSV: BOM, quoting, repeated and unknown headers, multi-value escaping, formula-prefix escaping and its inverse
- [x] 1.3 Manifest rows: required fields, seasons, favorite, row cap, repeated images
- [x] 1.4 Safe ZIP reader and malicious fixtures: traversal, absolute, duplicate, symlink, encrypted, nested, executable, bomb with a lying header, limits
- [x] 1.5 Label matching and approvals, plan builder with duplicates, unreferenced images, errors.csv

## 2. App

- [x] 2.1 Worker and client (open, extract, close)
- [x] 2.2 Import hook: dictionaries, approvals, concurrency 3, row keys, retry, quota stop
- [x] 2.3 Import screen, route, profile link, strings in en, uk, fr
- [x] 2.4 e2e: the included example manifest with generated images, an invalid row, a new category, a duplicate, a retry

## 3. Close-out

- [ ] 3.1 Full pipeline, PROGRESS, archive
