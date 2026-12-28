## Why

Phase 14 closes the MVP: a release must be reproducible by an operator, proven on a fresh install and on an upgrade, recoverable from a backup, and impossible to point at production from a preview. Nothing here deploys; the operator triggers every step.

## What Changes

- Release checks as scripts anyone can run locally: environment guard (preview never resolves to production, no secret in browser variables), built-bundle security scan, bundle size budget, upgrade rehearsal (older schema with data, then every later migration, compared with a fresh install), and restore rehearsal (database and storage objects backed up, wiped, restored, compared).
- A manually triggered release workflow that selects a tested commit, re-runs every check, records the release (commit, migration state, results, backup reference, changelog, rollback steps) and only then waits for explicit approval before the operator-controlled steps.
- An operator runbook with production settings, the release order, rollback and the unavailable-service state.

## Capabilities

### New Capabilities

None.

### Modified Capabilities

- `operations`: adds the release record, the rehearsals and the preview isolation. Existing administration and account requirements are not restated.

## Impact

`scripts/release/*`, `.github/workflows/release.yml`, `vercel.json` build command, `docs/RELEASE.md`, `.env.example`, CI. No schema, function or app behavior change. No deployment is performed.
