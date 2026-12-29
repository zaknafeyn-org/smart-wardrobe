# Design

## Context

`factory-intake` already supplies read-only polling, SQLite status and local submissions. The stored issue disposition is a snapshot, not publication authority. `scripts/factory/github.mjs` verifies readiness events but deliberately does not retain titles or bodies. `.github/workflows/ci.yml` already runs on pull requests. ADR 0012 keeps releases manual.

## Goals / Non-Goals

**Goals:** Prove two provider pairings, safe recovery, and a traceable path from one approved request to one draft PR.

**Non-Goals:** Automatic worker scheduling, merge or ready-for-review actions, automatic releases, changes to branch policy, billing, and autonomous security or infrastructure work.

## Decisions

- **Explicit pilot, separate from the poller.** Add a pilot entry point with start, status, cancel/recover and publish actions. Reuse intake identity and read-only authorization logic; fetch only the approved title/body or selected local request when needed. Pin the source revision, target repository, base SHA, and scope. Check current authorization at start and publish; refuse stale, missing, or contradictory evidence. Use an atomic single-run claim, durable checkpoints, and a stable run ID so restart does not enqueue a second draft. Do not edit the installed intake service or widen its read token.
- **Low-risk scope only.** Use documentation, isolated tests, or narrow benign fixes for the pilot. Deny auth, tenancy, privacy, quota, migration, dependencies, release, CI, factory tooling and permission paths, and security-sensitive or ambiguous work. Check both the plan and the actual diff; ask a maintainer if behavior changes and no accepted OpenSpec scope covers it. No execution of issue-supplied commands, attachments, or linked content.
- **Isolation is enforced outside prompts.** Use a disposable checkout inside a restricted execution environment, not just another worktree. Give implementation bounded write access; review and QA use fresh checkouts without publication access. Do not mount the operator home, SSH agent, host container socket, service environment, or production credentials. Constrain tools, network destinations, process lifetime, output size and resources outside the model. Separate approved provider access from arbitrary tool processes; if the host cannot enforce that boundary for a runner, disable that runner rather than weakening isolation. Execute project test commands only via controlled test profiles with synthetic/local services.
- **Pi adapters and advice.** Default to Pi JSON output with pinned CLI, dedicated profiles, explicit provider/model and schema-validated results. Use Sonnet for independent review of GPT-6.2 Sol implementation, and GPT-6.2 Sol at low thinking for review of Sonnet implementation. Prefer deterministic triage and QA commands; use Haiku for routine bounded summaries and Sonnet for architect advice, with a preapproved OpenAI adviser when appropriate. Allow one focused advisory round and escalate unresolved decisions to a human. Allow one configured Claude Code fallback only for eligible Anthropic startup/auth failures after inspecting or restoring the checkpoint. Do not treat rejections as runner failures or switch the required review provider.
- **Draft publication is a separate capability.** Let only the coordinator broker use a separately provisioned repository-scoped identity. Limit the broker to its run-specific branch and draft create/reconcile operations; GitHub content write permission is broader than that, so keep it out of agent environments and require effective default-branch protection without bypass. Bind operator confirmation to repository, branch, issue scope, and head. Check for an existing matching draft after ambiguous failures; stop on divergence without force-pushing. Store credentials outside the checkout and never echo them. Do not provision access or publish a live draft until the operator explicitly approves the live pilot.
- **Evidence follows the head.** Record base/head, provider, model, CLI, review findings, acceptance test results and trusted GitHub `ci` result. Reviewers assess the diff before seeing implementation-side opinions; a contributor or adviser who authored the patch cannot independently approve it. A blocked or incomplete draft is never reported verified, and changed heads require re-verification. Missing provider access or local infrastructure stays visible instead of becoming a fallback approval.

## Risks / Trade-offs

- Hosting integrations build pushed branches without creating GitHub deployments. Turn off `factory/**` builds in `vercel.json` and check that rule in the pushed commit; detecting builds afterwards would be too late.

- A GitHub draft writer is not inherently limited to drafts; use the broker boundary and verify repository protections before live access.
- Model access and sandbox behavior may differ between CLI versions. Verify both with fixtures and an explicitly authorized smoke run without assuming billing or authentication access.
- A stale snapshot can outlive an issue edit. Re-fetch the scope and authorization at publication and record precisely what the broker verified.

## Migration Plan

First migrate a disposable copy of SQLite state and exercise both runner directions and publisher recovery with fakes. Then require an explicitly approved live pilot with low-risk inputs. Disable pilot entry points and publisher credentials to roll back; leave intake running and preserve evidence for review. PR merge policy remains a separate change.
