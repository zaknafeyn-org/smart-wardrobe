## 1. Database

- [x] 1.1 Migration: `restore_jobs`, `restore_map`, RLS, job helpers
- [x] 1.2 Functions: begin, dictionaries, garment, outfit, settings, finish, rollback
- [x] 1.3 pgTAP: idempotency, mapping, adoption guard, archived garments and references, cross-member isolation, rollback scope
- [x] 1.4 Generated types

## 2. Pure core and worker

- [x] 2.1 `openBackup` and `extractAsset`: archive safety, version first, checksums, asset verification
- [x] 2.2 Dictionary planning and choices, restore plan, preflight, deterministic keys
- [x] 2.3 Worker and client for backup archives

## 3. App

- [x] 3.1 Database wrappers and room checks
- [x] 3.2 Restore hook (resume, stop on limits) and screen, route, profile link, strings en/uk/fr
- [x] 3.3 e2e: round trip to a second account, interruption and resume, confirmed removal, refusals

## 4. Close-out

- [ ] 4.1 Full pipeline, PROGRESS, archive
