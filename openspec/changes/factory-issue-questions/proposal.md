# Proposal

## Why

When discovery or planning lacks a detail, the run stops as "needs a maintainer" and the question stays on the host. The maintainer has to read `pilot status`, edit the issue and approve it again.

## What Changes

- Discovery and the planner can ask up to three short questions before any code is written.
- The factory posts them as a new comment, shows `factory:needs-answer`, and frees the worker for other issues.
- A maintainer's reply resumes the same run. The answer becomes part of the approved scope.
- The status comment names the current step, and the status label is removed after a merge.
- **BREAKING**: question text is the first model output shown on a public issue. It is bounded and inert.

## Capabilities

### New Capabilities

- `factory-issue-questions`: how the factory asks a maintainer for a missing detail and continues with the answer.

### Modified Capabilities

None in the baseline. The unarchived `factory-issue-status` delta is amended to allow bounded question text.

## Impact

`scripts/factory/` GitHub reader and `scripts/factory/pilot/` roles, scope, broker, status and dispatcher; the runbook; one new label. No new credentials, app changes or state schema change.
