# Proposal

## Why

A Factory draft that changes the interface has to be checked out and run before anyone can see the result. Feedback then describes screens in words, which a person or an agent has to interpret.

## What Changes

- After its checks pass, a run that touches the web app or its packages is rendered before and after the change on a fixed list of screens, on desktop and phone sizes.
- The draft description gets a collapsed section with the screens that look different, each with its name, address and size.
- The pictures live on a separate branch, `factory/<run>-screens`, and never enter the change itself.
- Pictures are evidence for the reader, not a gate: a failure is stated in the description and does not stop the draft.

## Capabilities

### New Capabilities

- `factory-pr-screenshots`: what a Factory draft shows about visible changes, and how the pictures are made.

### Modified Capabilities

- `factory-draft-pr`: publication may add one branch that holds only these pictures.

## Impact

`scripts/factory/pilot/` orchestrator, broker, status and new capture modules; the runbook. The host needs the Chromium that the pinned Playwright uses. No new credentials, app changes or model usage; about one to two more minutes per run.
