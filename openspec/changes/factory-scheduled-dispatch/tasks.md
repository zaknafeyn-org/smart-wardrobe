# Tasks

## 1. Selection and limits

- [x] 1.1 Parse declared paths from an approved issue and add the field to the five forms; test missing, empty, duplicate and injected sections and policy refusals, with no model call.
- [x] 1.2 Select the oldest unattempted approved issue under the run, draft, path-overlap and worker-slot limits; test cancelled and closed-draft scopes, overlapping paths, edited and re-approved issues, and interrupted runs.
- [x] 1.3 Add pause, resume, status and automatic pause; test pause during a run, authentication failure and consecutive failures.

## 2. Publication and runtime

- [x] 2.1 Publish a passing scheduled run without typed confirmation and verify open drafts; test revocation, failed checks, host-build and ruleset refusals, and that manual publish still requires the SHA.
- [x] 2.2 Refuse an untrusted checkout and fetch the base over HTTPS; test dirty and unmerged checkouts and that credentials are not read first.
- [x] 2.3 Add systemd units and runbook steps for the pinned checkout, enable, pause, update and rollback; verify unit syntax, non-overlap, and that bwrap works inside the service.

## 3. Live evidence

- [ ] 3.1 After the code is on `main`, dispatch one approved low-risk issue from the service with maintainer approval to enable it; confirm one draft, no Vercel build, limits and pause working, and record the evidence in `docs/PROGRESS.md`. Do not merge the draft.
