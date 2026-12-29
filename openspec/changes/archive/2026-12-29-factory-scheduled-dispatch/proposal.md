# Proposal

## Why

The factory notices approved issues every ten minutes but does nothing until the maintainer starts a run and publishes it by hand. The maintainer wants an approved issue to arrive as a draft pull request, with the decision made on the draft.

## What Changes

- A separate, opt-in scheduled service picks up one approved `factory:ready` issue at a time, runs it through the existing pilot and publishes a draft.
- **BREAKING**: for scheduled runs, the issue approval replaces the per-commit publish confirmation. Manual runs keep it.
- Issue forms gain "Files the change may touch". An issue without it is not picked up.
- Limits on runs per day and open drafts, a pause switch, and automatic pause after repeated or authentication failures.
- The service runs from its own pinned checkout, not the maintainer's working copy.
- The factory still never marks a draft ready, merges or deploys. Local submissions stay manual.

## Capabilities

### New Capabilities

- `factory-dispatch`: Unattended selection of approved issues, its limits, pause and failure behavior.

### Modified Capabilities

- `factory-draft-pr`: who authorizes a run and its publication.

## Impact

`scripts/factory/pilot/`, new systemd units, the five issue forms and the runbook. The publisher credential becomes reachable by a scheduled service, and runs consume model plans unattended. The read-only intake service is unchanged.
