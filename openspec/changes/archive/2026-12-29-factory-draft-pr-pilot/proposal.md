# Proposal

## Why

Verified intake can identify authorized work, but it does not yet turn that work into a reviewable patch. Pilot one task at a time through a draft PR to prove agent isolation, review independence, and recovery before granting any merge authority.

## What Changes

- Add an explicit operator-started pilot for a currently authorized GitHub issue or a local direct/OpenSpec submission. Keep scheduled intake read-only and unchanged.
- Run implementation and review in isolated workspaces using Pi, with Claude Code fallback only for Anthropic harness or authentication failures. Allow bounded advice from an architect without giving it approval authority.
- Independently review changes with the other model provider. Verify acceptance and CI against the exact PR head; record blockers and incomplete evidence instead of treating a draft as approved.
- Publish only a draft PR through a restricted coordinator after a separate operator confirmation. Never merge, mark ready, deploy, or change repository settings in the pilot.

## Capabilities

### New Capabilities

- `factory-draft-pr`: Operator-controlled execution, independent verification, and draft-only publication for eligible factory work.

### Modified Capabilities

None. `factory-intake`, `workspace-tooling`, and ADR 0012 remain the baseline; the pilot is not entered through `tick` or `submit`.

## Impact

Adds a pilot entry point, run state, isolation and CLI adapters, evidence records, and a draft publisher under factory tooling. Reuses GitHub `ci` and the existing intake database without granting the poller new permissions. No application or production changes.
