# Proposal

## Why

An approved issue shows nothing about what the factory is doing with it. Issue #23 was skipped for an empty field, and finding that out needed a terminal.

## What Changes

- The factory shows each approved issue's state with one status label and one comment that it updates in place.
- States: skipped (with the reason), in progress, draft ready (with the link), needs a maintainer, failed.
- The publisher identity gains **Issues: read and write**. The coordinator may only manage its own status labels and comment.
- Reporting failures never stop or change a run.

## Capabilities

### New Capabilities

- `factory-issue-status`: what an approved issue shows about factory progress.

### Modified Capabilities

None.

## Impact

`scripts/factory/pilot/` broker and dispatcher, the publisher token's permissions, the runbook. No app changes.
