# factory-draft-pr Specification

## Purpose

Turn explicitly selected, authorized maintenance work into a draft pull request with independent review and reproducible verification evidence.

## Requirements

### Requirement: Explicit pilot authorization
A run SHALL start from a currently authorized issue or local submission selected by an operator, or from a currently authorized issue selected by enabled dispatch, and SHALL be bound to that approved scope. It SHALL recheck authorization before publishing. The scheduled intake SHALL never start a run.

#### Scenario: Authorization changes during implementation
- **WHEN** an issue closes, approval is withdrawn, or approved scope changes before publication
- **THEN** the coordinator blocks publication and reports the reason.

#### Scenario: Scope exceeds the pilot policy
- **WHEN** a request would touch sensitive contracts or paths or cannot be classified as low risk
- **THEN** the coordinator stops and refers it to a maintainer instead of starting autonomous work on it.

### Requirement: Isolated and bounded execution
The pilot SHALL run at most one work item at a time, isolate agent files and tools by role, and keep publisher credentials, host secrets, and production services outside agent reach. Submitted instructions and links SHALL NOT authorize extra tools, arbitrary network access, or expanded scope.

#### Scenario: A run is interrupted
- **WHEN** the worker stops before completion
- **THEN** restart exposes the checkpoint and requires deliberate recovery without duplicate publication or assuming unverified artifacts are valid.

### Requirement: Provider-preserving runner fallback
The pilot SHALL use Pi as the default agent runner with a configured model and provider per role. Claude Code fallback SHALL be limited to Anthropic runs with a classified Pi harness or authentication failure. It SHALL reuse the same isolation, budget, and result contract.

#### Scenario: OpenAI review is unavailable
- **WHEN** a run requires OpenAI review and OpenAI is unavailable
- **THEN** the pilot reports the blocker and does not replace that review with Anthropic approval.

### Requirement: Bounded architect advice
Agents SHALL request advice through the coordinator using a focused question and relevant evidence. Advice SHALL be recorded and non-binding, and a participant who co-authored a change SHALL NOT supply its independent review.

#### Scenario: Design decision cannot be resolved within the advisory budget
- **WHEN** the architect cannot resolve a question without a product or policy decision
- **THEN** the run pauses for a maintainer instead of granting the adviser authority to expand scope.

### Requirement: Independent SHA-bound verification
The pilot SHALL require review by the other provider, plus acceptance and trusted CI evidence for the exact published head before reporting a draft as verified. Missing, stale, failed, or blocking evidence SHALL be visible and SHALL NOT count as verification.

#### Scenario: Draft head changes after verification
- **WHEN** a new commit changes the draft PR head
- **THEN** earlier review, acceptance, and CI evidence cannot verify the new head without a fresh pass.

### Requirement: Draft-only publication
Only the coordinator SHALL publish one reviewed commit: for a manual run after explicit operator confirmation of that commit, and for a scheduled run on the authority of the current issue approval once review and local checks pass. It SHALL reconcile existing branches and drafts before retrying and SHALL NOT mark a PR ready, merge, or trigger deployment.

#### Scenario: Branch push would start a host build
- **WHEN** the commit to publish does not turn off hosting builds for factory branches
- **THEN** the coordinator refuses before pushing anything.

#### Scenario: Publisher retries after an ambiguous response
- **WHEN** a push or draft creation may already have succeeded
- **THEN** the coordinator checks the remote state before retrying and does not create a duplicate draft or overwrite an unexpected head.

#### Scenario: A scheduled run passes its checks
- **WHEN** its approval is still current and dispatch is not paused
- **THEN** one draft is published without further confirmation and waits for the maintainer.
