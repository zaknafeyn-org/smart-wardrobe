# Factory intake spec delta

## Purpose

Collect and reconcile GitHub issues and maintainer requests in a local queue without executing the requested work.

## ADDED Requirements

### Requirement: Structured GitHub intake
The repository SHALL provide separate Issue Forms for bugs, features, improvements, change requests, and infrastructure work. No form SHALL grant implementation authorization.

#### Scenario: Submit a bug
- **WHEN** a reporter opens the bug form
- **THEN** it requires reproduction steps, expected and actual behavior, environment, and impact, without asking for secrets or private wardrobe data.

### Requirement: Scheduled issue discovery
The factory SHALL poll the configured repository for open issues every ten minutes when its scheduler is enabled and record the time and outcome of each poll.

#### Scenario: Pagination excludes pull requests
- **WHEN** polling returns multiple pages containing issues and pull requests
- **THEN** the factory considers issues across all pages and does not enqueue pull requests.

### Requirement: Durable eligibility
The factory SHALL preserve one durable record per repository and issue number. An open issue is eligible only with current maintainer authorization through `factory:ready`; material edits SHALL invalidate the approved scope until it is approved again.

#### Scenario: Repeat after restart
- **WHEN** the same authorized issue is discovered after a restart
- **THEN** the factory updates the existing record without creating duplicate work.

#### Scenario: Change or withdrawal
- **WHEN** a known issue is closed, loses `factory:ready`, or its title or body changes after approval
- **THEN** it is no longer eligible until the applicable approval is restored or renewed for the current scope.

#### Scenario: Poll fails partway through
- **WHEN** a poll cannot complete or its authorization data is unavailable
- **THEN** status reports the failure and stale data is not presented as current eligibility or mistaken for issue closure.

### Requirement: Local manual intake
The factory SHALL allow an authorized local operator to record a direct request or a reference to an existing active OpenSpec change without writing to GitHub or starting work.

#### Scenario: Invalid change reference
- **WHEN** a local submission names an unknown or archived OpenSpec change
- **THEN** the factory reports an error without adding a queue entry.

### Requirement: Dry-run boundary
The factory SHALL NOT write to GitHub, dispatch agent jobs, execute submitted instructions, fetch submitted attachments or links, create branches or PRs, or merge changes in dry-run mode.

#### Scenario: Eligible issue contains instructions
- **WHEN** an eligible issue contains commands or links
- **THEN** intake treats them as data and records the issue without executing commands or following links.

### Requirement: Service readiness reporting
The factory SHALL provide an operator preflight that reports whether the service environment can launch the configured Pi CLI and access its local state and read-only GitHub source without dispatching a model job.

#### Scenario: Missing runtime or access
- **WHEN** preflight detects that the Pi runtime, local state path, or GitHub read access is unavailable
- **THEN** it exits unsuccessfully with an actionable diagnostic that does not expose credentials.
