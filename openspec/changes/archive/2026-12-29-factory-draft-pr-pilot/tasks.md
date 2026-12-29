# Tasks

## 1. Operator entry and durable runs

- [x] 1.1 Add an opt-in pilot CLI and durable run/checkpoint state; verify migration from disposable intake state, one active claim, cancellation, restart recovery, and unchanged scheduled polling.
- [x] 1.2 Bind selected GitHub issues and direct/OpenSpec submissions to approved scope and a base SHA; test stale and revoked issue authorization, scope edits, invalid local submissions, and fail-closed classification of sensitive plans and diffs. Document operator start and recovery.

## 2. Isolated role execution

- [x] 2.1 Enforce role-specific workspace, tool, process, and network boundaries; prove the runner cannot see publisher or production secrets, host sockets, or files outside its allowed workspace, and that issue links are not fetched. Document supported host checks and fail-closed behavior.
- [x] 2.2 Implement Pi JSON and Claude Code adapters with explicit role/provider/model selection, bounded usage, schema checks, and checkpoint-safe retries; test malformed output, timeouts, eligible Anthropic fallback, and refusal to switch providers or retry a negative review.
- [x] 2.3 Implement structured architect requests and independent review assignment; test the advisory budget, maintainer escalation, independence from patch authors, and both OpenAI/Anthropic directions with fixtures.

## 3. Draft publication and verification

- [x] 3.1 Implement the coordinator-only draft broker with fresh authorization checks and explicit head-bound operator confirmation; test missing confirmation, revocation, ambiguous GitHub results, existing draft reuse, divergent branch refusal, and absence of merge/ready/release actions. Document the separately scoped identity and protection preflight.
- [x] 3.2 Attach review, fresh-checkout acceptance tests, and trusted CI evidence to the exact PR head; test stale head, wrong check source, missing evidence, failing tests, and blockers. Document verified vs. incomplete draft status.

## 4. Pilot evidence

- [x] 4.1 Run the full fixture suite and strict OpenSpec validation; verify isolated runners and both provider directions on approved low-risk work, including one GitHub issue and one manual submission. Publish only after explicit live approval, record the draft/CI evidence or blockers in `docs/PROGRESS.md`, and verify intake remains read-only. Do not merge.

## 5. Review findings

- [x] 5.1 Stop draft publication from starting Vercel builds: turn off `factory/**` in `vercel.json`, refuse to publish a commit without that rule, and correct the runbook and progress log. Verify with the fixture tests, then publish a new draft after the rule is on `main` and confirm its head has no Vercel status.
