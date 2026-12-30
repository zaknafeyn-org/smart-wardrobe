# Design

## Context

Only the broker holds the publisher token, behind an allowlist of method and path. Approval is judged from `factory:ready` label events and title or body edits, so other labels and comments do not disturb it.

## Goals / Non-Goals

**Goals:** state visible on the issue without noise.

**Non-Goals:** reacting to comments, notifications beyond GitHub's own, status for local submissions, progress per stage.

## Decisions

- **Labels** `factory:in-progress`, `factory:draft-ready`, `factory:skipped`, `factory:needs-maintainer`, `factory:failed`: filterable in the issue list. The maintainer creates them once; the factory does not create labels.
- **One comment**, found by a hidden marker and edited, so a waiting issue is not spammed. It is rewritten only when state or reason changes.
- **Narrow broker operations:** list, create and update this issue's comments; add and remove only the five status labels. No call can send `factory:ready`, change an issue or touch another label.
- **Draft ready is cleared** when the draft closes; merging closes the issue through `Closes #n`, which the draft body should use instead of `Refs`.
- Limits and pause are not written to every waiting issue; they stay in `dispatch-status`.

## Risks / Trade-offs

- GitHub's Issues write permission is wider than the broker's use: it could edit issues or apply `factory:ready`. With a maintainer's own token that would be self-approval → agents never see the token. The maintainer chose to use their own account and accepts this; a separate bot account would remove it.
- Comments are public → fixed wording plus the policy's reason only.
