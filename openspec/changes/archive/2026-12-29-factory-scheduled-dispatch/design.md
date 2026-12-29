# Design

## Context

`scripts/factory/pilot/` already implements claim, scope binding, isolated roles, checks, the draft broker and verification. Runs need declared paths, publish needs `--confirm`, the base fetch uses the operator's SSH remote, and the intake service runs from the maintainer's working copy. ADR 0013 makes every merge a release and forbids unattended merging.

## Goals / Non-Goals

**Goals:** approved issue to draft without operator commands; bounded cost; easy to stop.

**Non-Goals:** merging, marking ready, automatic retry or recovery, reacting to PR comments, issue comments or other new GitHub write permissions, local submissions, parallel runs.

## Decisions

- **A `dispatch` command with its own timer and service**, reading `pilot.env`. Extending `tick` was rejected: intake would gain the publisher token and model logins. Each wake does, in order: check runtime and pause, verify open drafts (reads only), check limits and the worker slot, pick an issue, run, publish.
- **Paths from the issue.** Each form gets an optional "Files the change may touch" field, one path per line. Exactly one such section is accepted. It is part of the title and body that approval is bound to. Letting a model choose paths was rejected because the policy's plan check would then be self-declared.
- **Publication authority is the label.** The existing `publishable` checks, ruleset and host-build refusals and authorization rechecks stay. Only the typed SHA is replaced. The maintainer therefore does not see agent output before it is public.
- **Attempted means any run**, including cancelled ones; today's unique index allows a cancelled scope to run again, which would loop. A new attempt needs an edited and re-approved issue.
- **Defaults:** 12 scheduled runs per rolling 24 hours, 3 open factory drafts, pause after 2 consecutive failed scheduled runs or any authentication failure. Configurable in `pilot.env`. The run limit is a guard against a fault or a flood of approvals, not a budget: the three pilot runs, all one-line documentation edits, used about 4,700 to 7,200 recorded tokens each and the clean one finished in under two minutes before CI. Real fixes will cost more, and the Claude Code path under-counts cached input. Review the number after 20 scheduled runs. Tokens are recorded, not capped; per-run tool, turn and time bounds already exist.
- **No overlapping drafts.** Skip an issue whose declared paths contain, or are contained by, the paths of an open factory draft. It stays eligible once that draft closes. This avoids merge conflicts between drafts.
- **State without a schema change.** Mark runs `scheduled` in their data and count claim events; keep pause as a file in the state directory. A schema bump would break an intake poller running older code.
- **Dedicated checkout** under `~/.local/share/smart-wardrobe-factory/`. Refuse unless it is clean and its HEAD is in the fetched default branch. No self-update. Fetch the base over HTTPS, as the repository is public and a service has no SSH agent.

## Risks / Trade-offs

- A published draft contains unreviewed-by-human text on a public repository and runs in CI → approval gate, narrow path policy, CI without secrets.
- `NoNewPrivileges=yes` may stop bwrap under this host's AppArmor policy → verify the real service before enabling; do not weaken the sandbox to make it pass.
- The ruleset needs up-to-date branches. After one draft merges, the others need updating, which changes their heads: factory verification then reports them incomplete and CI reruns → the required check still gates the merge; review the update before merging.
- A sleeping laptop or killed service leaves an interrupted run holding the slot → visible in status; the operator recovers or cancels.
- A versioned Claude Code path can disappear on update → preflight on every wake.

## Migration Plan

Fixtures first. Then merge, create the pinned checkout, run `dispatch` once by hand, then from systemd, and only then enable the timer. Roll back by disabling the timer; manual pilot commands keep working.
