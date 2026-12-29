# Design

## Context

See `proposal.md` for scope and `FACTORY_PLAN.md` for later phases. The repository pins Node 22.18.0 and pnpm 10.12.1. Pi 1.11.0 documents a Node minimum of 22.19; use a separate runtime rather than changing the project's build pin. The user systemd manager previously reported `degraded`; service readiness must be demonstrated, not assumed.

## Goals / Non-Goals

**Goals:** An auditable intake boundary with fixture-driven tests, a portable one-shot CLI, and repeatable host preflight.

**Non-Goals:** A worker, model calls, adviser routing, Claude Code fallback, GitHub writes, repository policy changes, or automated release.

## Decisions

- **Short poll command, external scheduler.** Expose `tick`, `doctor`, `status`, and `submit`. A systemd user timer invokes the same `tick` another scheduler could invoke. Bound each run to less than the ten-minute cadence and prevent overlapping polls. Do not rely on an always-running coordinator or a webhook listener.
- **Read-only GitHub source.** Allowlist the single configured repository and use a credential limited to the required reads. Start with paginated open-issue reconciliation rather than an incremental timestamp cursor. Verify previously known items that disappear before marking them closed; an incomplete snapshot is not a deletion signal. Do not fetch comments, attachments, or submitted links for this slice.
- **Authorization tied to scope.** Verify the latest relevant `factory:ready` label event against a configured maintainer allowlist. Bind approval to the title/body revision; use trusted issue edit metadata if available. If the source cannot prove approval follows a material edit, fail closed and require a fresh authorized label event. Never infer approval from issue prose, form choice, or the mere presence of a label.
- **SQLite state.** Use transactional upserts keyed by repository and issue number, with a separate namespace for local submission IDs. Commit reconciled state only after a complete poll; retain the last successful observation and surface failures or expired observations as stale. Local submissions contain an explicit local operator action and are not aliases for an unlabeled GitHub issue. Keep state and credentials out of Git.
- **Preflight without dispatch.** Use pinned, absolute service paths and a dedicated Pi profile. Check Pi launch, state access, and read-only GitHub reachability. No model invocation, worker credentials, or GitHub write permissions are needed. Test source failures with fixtures before a live read-only smoke run.

## Risks / Trade-offs

- Full snapshots cost more as issue volume grows. Bound timeouts, respect rate-limit responses, and report staleness instead of advancing partial state.
- Issue data may contain sensitive content. Store only what eligibility and status need; redact logs and never render issue text as executable input.
- User timers depend on host and login policy. Verify the service from its real environment and document any limitation; do not change host-wide policy without approval.

## Migration Plan

First run against fixtures and a disposable state directory; then prove preflight and repeated read-only timer ticks. Document how to disable the timer and back up SQLite state while the service is stopped. Restoring to another host requires fresh credentials, preflight, and a complete poll before treating eligibility as current.
