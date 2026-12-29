# Spec Delta

## MODIFIED Requirements

### Requirement: Explicit pilot authorization
A run SHALL start from a currently authorized issue or local submission selected by an operator, or from a currently authorized issue selected by enabled dispatch, and SHALL be bound to that approved scope. It SHALL recheck authorization before publishing. The scheduled intake SHALL never start a run.

#### Scenario: Authorization changes during implementation
- **WHEN** an issue closes, approval is withdrawn, or approved scope changes before publication
- **THEN** the coordinator blocks publication and reports the reason.

#### Scenario: Scope exceeds the pilot policy
- **WHEN** a request would touch sensitive contracts or paths or cannot be classified as low risk
- **THEN** the coordinator stops and refers it to a maintainer instead of starting autonomous work on it.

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
