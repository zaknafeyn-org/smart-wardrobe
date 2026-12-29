# Tasks

## 1. Issue forms and local intake

- [x] 1.1 Add Bug, Feature, Improvement, Change Request, and Infrastructure forms; verify YAML, required fields, and that no form applies `factory:ready` or requests private data.
- [x] 1.2 Implement the factory CLI and versioned SQLite state; test submission IDs, persistence across restart, and operator status with a disposable state directory.
- [x] 1.3 Add and document direct requests and OpenSpec references; test that valid requests queue locally, unknown or archived changes fail, and neither path starts work.

## 2. Read-only reconciliation

- [x] 2.1 Implement bounded, paginated GitHub reads and transactional reconciliation; test PR exclusion, duplicate polls, missing-item confirmation, partial failure, and stale status.
- [x] 2.2 Verify the readiness label actor and approved scope; test unlabeled issues, untrusted label actors, removal, closure, edits, missing evidence, and fresh approval.
- [x] 2.3 Enforce dry-run boundaries; test that hostile issue text does not cause shell execution, URL fetches, model dispatch, or GitHub mutations, and document the credential scope and log redaction.

## 3. Host preflight and scheduling

- [x] 3.1 Implement `doctor` and document separate pinned Pi and project runtimes and a dedicated profile; test missing executable, inaccessible state, and failed GitHub reads without model calls or secret disclosure.
- [x] 3.2 Add opt-in systemd user unit templates for a ten-minute cadence and document install, pause, status, state backup, and host transfer; verify unit syntax, timeout, and non-overlap.
- [x] 3.3 Verify the complete dry run with fixture-based restart and repeat-tick tests, then observe successive read-only ticks and Pi launch checks in the actual service environment when access permits. Record results or blockers in `docs/PROGRESS.md` and run strict validation on the change and full tree.

## Workflow follow-up

- Archive only after verification and review. Use a separate change for draft PR execution, Claude Code fallback, and both cross-provider review directions.
