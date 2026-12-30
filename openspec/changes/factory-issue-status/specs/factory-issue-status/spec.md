# Spec Delta

## Purpose

Show on each approved issue what the factory is doing with it, so a maintainer does not need the host's logs.

## ADDED Requirements

### Requirement: Current state on the issue
For an approved issue that dispatch or a manual run handles, the factory SHALL show exactly one current state label and one status comment, updating them in place.

#### Scenario: A run progresses
- **WHEN** a run starts and later publishes a draft
- **THEN** the issue shows in progress and then draft ready with the draft link, in the same comment.

#### Scenario: The factory cannot continue
- **WHEN** a run needs a maintainer or fails
- **THEN** the issue shows that state with a short reason and what to do next.

### Requirement: Skips are explained once
The factory SHALL say why an approved issue is skipped, and SHALL NOT repeat an unchanged message on later wakes.

#### Scenario: The files field is empty
- **WHEN** dispatch skips the issue on several wakes
- **THEN** one comment names the empty field and how to approve the issue again.

### Requirement: Reporting cannot widen authority
Status reporting SHALL NOT add or remove the approval label, edit or close an issue, or publish secrets, host paths or raw model output other than the bounded question text defined by `factory-issue-questions`. A reporting failure SHALL NOT alter a run.

#### Scenario: GitHub refuses the comment
- **WHEN** posting status fails
- **THEN** the run continues and the failure is visible in dispatch status.
