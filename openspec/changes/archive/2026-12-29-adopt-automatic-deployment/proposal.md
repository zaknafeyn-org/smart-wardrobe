# Proposal

## Why

The accepted documents say nothing deploys without a manual release, but pushes to `main` already deploy the web app. The maintainer chose to keep automatic deployment, so the contract must say that a merge is a release.

## What Changes

- **BREAKING**: the manual release is no longer the only route to production. ADR 0013 supersedes that part of ADR 0012.
- Merging requires a passing pull request check and a maintainer's decision.
- Software agents do not merge unattended until a later decision provides the gates in ADR 0013.
- Correct the release, testing, architecture, plan and agent documents.

## Capabilities

### New Capabilities

None.

### Modified Capabilities

- `operations`: release approval now distinguishes merges, which also apply database migrations and deploy functions, from operator-started releases.

## Impact

Documentation and repository settings. No application, workflow or factory code changes.
