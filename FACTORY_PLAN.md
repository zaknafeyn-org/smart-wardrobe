# Smart Wardrobe software factory — updated plan

Use **Pi as the primary agent CLI for both OpenAI and Anthropic models**. Keep **Claude Code as a fallback CLI for Anthropic roles**, not as a substitute for an independent OpenAI review. Poll GitHub Issues **every 10 minutes**.

## 1. Run Pi under a deterministic coordinator

- Run a `systemd` user timer on the current machine. Each poll updates the SQLite queue and exits; a separate worker processes **one issue at a time**. Long builds must not delay the next poll.
- Invoke Pi in JSON mode with an explicit provider, model, and thinking level. Use a dedicated factory profile, not the interactive Pi profile. The coordinator validates each role’s structured result and records the model, CLI, outcome, and commit SHA.
- Give Claude Code the same role inputs, output contract, and workspace restrictions. Fall back only when Pi cannot start or complete an **Anthropic** run due to a harness or authentication problem—not when a reviewer rejects a patch. If a failed run may have modified files, inspect or restore the checkpoint before retrying.
- Pin Pi and Claude Code separately from the project toolchain. This host has **Pi 1.11.0** and **Claude Code 2.1.358**. Pi’s documented Node minimum is **22.19**, while Smart Wardrobe pins **22.18.0**. Keep separate runtimes and verify both from the non-interactive service environment before enabling the timer.

## 2. Start with economical role defaults

These are pilot defaults from the local Pi model catalog, not confirmation of service-account access or pricing. Pin the exact IDs in configuration after checking both.

| Role                          | Default                                                                                 | When to escalate                                                                                                                                         |
| ----------------------------- | --------------------------------------------------------------------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------- |
| **Coordinator**               | No model                                                                                | Enforces queue, permissions, timeouts, retry limits, and merge gates. Sends policy exceptions to a maintainer.                                           |
| **Triage**                    | Claude Haiku 4.5                                                                        | Asks the architect about conflicting requirements, unclear scope, or likely cross-cutting changes. Routine labeling and duplicate checks use code first. |
| **Architect / lead adviser**  | Claude Sonnet 4.6 by default                                                            | Uses GPT-6.2 Sol for difficult cross-cutting work when an OpenAI adviser is appropriate. Runs only for nontrivial planning or escalations.               |
| **Implementer**               | GPT-6.2 Sol, low thinking                                                               | Uses medium thinking for a bounded retry. In the reverse-provider pilot, Claude Sonnet 4.6 implements.                                                   |
| **Independent code reviewer** | Claude Sonnet 4.6 for OpenAI patches; GPT-6.2 Sol at low thinking for Anthropic patches | Escalates unresolved correctness or design questions to an adviser or maintainer.                                                                        |
| **QA verifier**               | No model for test execution; Claude Haiku 4.5 for routine evidence summaries            | Uses Sonnet or GPT-6.2 Sol when acceptance evidence is ambiguous. A model summary cannot override a failing check.                                       |

Keep prompts scoped to the issue, relevant OpenSpec requirements, changed files, and targeted test output. Set per-role context, turn, and retry limits. A provider outage pauses work that needs that provider; it does not turn cross-provider review into same-provider approval.

### How roles ask for advice

Triage, implementers, reviewers, and QA can ask the **architect** for advice through the coordinator. The architect escalates genuine product decisions, risky architecture changes, and policy exceptions to a **human maintainer**. Each request includes one decision question, the evidence, and the options already considered. Allow one advisory round by default; avoid open-ended agent conversations.

Advice is non-binding and recorded. A reviewer files its initial findings before seeing implementation-side advice, and an adviser who helped author the patch cannot also supply its independent approval.

## 3. Keep the existing intake and merge rules

- **Intake:** GitHub Issues remain primary. Ship Bug, Feature, Improvement, Change Request, and Infrastructure forms. The factory can triage open issues, but only maintainer-approved `factory:ready` issues enter implementation. Direct requests and OpenSpec submissions use the same queue and gates.
- **Verification:** Keep GitHub CI required. Run focused local tests first, use OpenSpec for behavioral changes, and record physical-device or hosted checks separately. Review and QA evidence must match the exact PR head.
- **Merge:** A merge deploys to production, so the factory does not merge on its own. Unattended merging of low-risk PRs waits for the gates and new decision in [ADR 0013](docs/adr/0013-automatic-deployment-on-merge.md). Agents do not hold merge credentials.
- **Portability:** Version the role definitions, runner adapters, scheduler templates, and runbook. Keep credentials and state outside Git. To move hosts, pause and drain, transfer state, re-provision credentials, run preflight, reconcile open PRs, and start the new timer.

**First implementation slice:** Create the dry-run OpenSpec change, add the five Issue Forms, and prove that the 10-minute poll and Pi preflight work under `systemd`. Then test the Claude Code fallback and both cross-provider review directions on draft PRs before granting merge access.
