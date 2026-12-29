# Proposal

## Why

Smart Wardrobe needs one repeatable way to turn GitHub Issues and maintainer requests into queued work. Prove intake and host readiness before allowing any agent to act on a request.

## What Changes

- Add GitHub Issue Forms for bugs, features, improvements, change requests, and infrastructure work.
- Discover issues through read-only polls every ten minutes. Track candidates in a durable local queue and distinguish discovery from maintainer authorization.
- Accept local maintainer submissions for direct requests and existing OpenSpec changes without bypassing the dry-run boundary.
- Provide a non-interactive Pi preflight and operator status on the current host, with a portable CLI independent of the scheduler.
- Defer model jobs, Claude Code fallback, PR creation, automated reviews, and merges to later changes.

## Capabilities

### New Capabilities

- `factory-intake`: Read-only GitHub discovery, local manual intake, durable eligibility tracking, and dry-run operator controls.

### Modified Capabilities

None. The existing `workspace-tooling` requirements and ADR 0012 remain unchanged.

## Impact

Future changes affect `.github/ISSUE_TEMPLATE/`, local factory tooling and service templates, and operator documentation. No production services, deployment workflows, repository settings, or app behavior change.
