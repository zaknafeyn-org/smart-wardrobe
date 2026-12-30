# Design

## Context

`dispatch.mjs` currently parses a required paths section and calls `bindScope`. `orchestrate.mjs` uses that bound list for the implementer prompt and final diff validation. The runner already supports read-only roles; the scheduled dispatch run record already stores scope, model records and checkpoints.

## Goals / Non-Goals

Use one discovery call on the implementer’s provider and keep the other provider independent. No extra write capability during discovery, user confirmation step, automatic widening, or change to manual start.

## Decisions

- **Distinguish omission from malformed input.** Treat a missing section, blank section and `_No response_` as omitted. Refuse duplicates and non-path prose. Read and classify the same approved snapshot used for dispatch selection; never substitute discovery for a rejected explicit list. Use the fixed-form heading handling planned by `factory-behavior-changes` rather than exempting reporter-written text from policy.
- **Discover within an already claimed run.** After the usual trust, approval, capacity and preflight checks, claim the issue revision before the first model call so discovery counts toward the daily run budget and cannot repeat on every wake. Add a read-only role with a small tool, turn and time budget, no shell or extra network access, and a strict result contract of exact paths or escalation. Inspect a read-only checkout of the pinned base, not the live dispatch checkout. Do not expose credentials. Use the current role infrastructure rather than a new provider or harness.
- **Validate and pin before writes.** Reject more than the existing ten-file limit and reject directories, globs, absolute or noncanonical paths and policy-forbidden files. Check paths against Git tree metadata: existing targets must be ordinary files; new targets must be literal names under an existing safe directory, with no symlink or submodule in the path. Store the resolved paths and base in the checkpoint and bind them to the approved revision; recheck current approval before implementation, recovery and publication. Keep the existing diff guard and 300-line limit. Do not treat the model result as authority to widen scope.
- **Defer an inferred overlap.** Preserve the validated scope in a waiting checkpoint that releases the worker slot. Later wakes consider other issues while the overlap remains and reclaim the same run only once its approval is current and the paths are clear. A pause must prevent implementation from starting after discovery. Recovery reuses frozen paths and rechecks approval and overlap; it cannot bypass scheduled policy. Use the current run storage rather than introducing a second queue.
- **Separate behavior-change specification.** The active `factory-behavior-changes` proposal keeps its own OpenSpec workflow and exemption for the run-specific spec directory. Its declared-path assumption must be reconciled with resolved paths when integrating the two changes; this change adds no other exemption.

## Risks / Trade-offs

- Inference can miss needed tests or translation files. The model must include them when applicable; if the plan cannot be completed within policy, stop rather than broadening dynamically.
- An inference call can consume usage without producing a draft. Count it against the existing run limit, record the outcome and use the existing authentication-failure handling.
- The current text policy can refuse requests for unrelated reasons. Path inference is not authority to bypass it or a replacement for the separate behavior-change proposal.

## Migration Plan

No production data or services change. Verify with scripted model responses before a maintainer updates the dedicated checkout from an accepted default-branch commit. Keep the existing timer pause switch as the immediate rollback; revert the change before updating that checkout again if needed.
