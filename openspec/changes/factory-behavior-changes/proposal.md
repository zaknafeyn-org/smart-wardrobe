# Proposal

## Why

The factory stops every change in behavior, so feature and improvement issues spend model usage and end without a draft. #23 had to be done by hand.

## What Changes

- **BREAKING**: an approved issue now counts as accepted scope for a behavior change. The factory writes an OpenSpec change from it and implements it without a separate approval.
- The other provider reviews the proposal against the issue and the code against the proposal. The maintainer judges both in the draft PR.
- The coordinator formats the changed files, and failing checks get one repair round.
- Change-request issues are no longer refused just for their form's fixed headings.
- Baseline specs are not edited or archived by the factory. Sensitive areas, infrastructure and removed requirements still go to a maintainer.

## Capabilities

### New Capabilities

- `factory-behavior-change`: how the factory specifies, implements and reviews a behavior change from an issue.

### Modified Capabilities

None.

## Impact

`scripts/factory/pilot/` roles, tools, policy and orchestrator. More model usage per run. No app or repository-setting changes.
