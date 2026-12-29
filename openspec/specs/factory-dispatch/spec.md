# factory-dispatch Specification

## Purpose

Turn maintainer-approved issues into draft pull requests without an operator starting each run, within limits the maintainer controls.

## Requirements

### Requirement: Opt-in scheduled dispatch
Dispatch SHALL run only when the maintainer enables it, separately from read-only intake, and SHALL start at most one run at a time, taking the oldest approved issue that has not been attempted.

#### Scenario: Dispatch is not enabled
- **WHEN** an issue is approved and only intake is running
- **THEN** no run starts.

#### Scenario: A run is still active or interrupted
- **WHEN** dispatch wakes while the worker slot is held
- **THEN** it starts nothing and does not recover the other run.

### Requirement: Declared paths come from the approved issue
Dispatch SHALL take the paths a change may touch only from the approved issue's declared section, and SHALL apply the same low-risk policy as a manual run.

#### Scenario: Paths are missing or refused
- **WHEN** an approved issue declares no paths or fails the policy
- **THEN** no model runs, the reason is reported and the next issue is considered.

### Requirement: No repeated attempts
Dispatch SHALL NOT start a second run for a scope that already had one, whatever its outcome, or while the issue has an open factory draft.

#### Scenario: The maintainer cancels a run or closes its draft
- **WHEN** the approved scope is unchanged
- **THEN** dispatch does not start it again.

### Requirement: Spending and backlog limits
Dispatch SHALL enforce a maximum number of scheduled runs in 24 hours and a maximum number of open factory drafts.

#### Scenario: A limit is reached
- **WHEN** another approved issue is waiting
- **THEN** dispatch starts nothing and reports which limit applies.

### Requirement: No overlapping drafts
Dispatch SHALL NOT start work on paths that overlap those of an open factory draft.

#### Scenario: An approved issue touches a file already in a draft
- **WHEN** another issue is waiting with separate paths
- **THEN** dispatch skips the overlapping issue without attempting it and considers the other.

### Requirement: Pause
The maintainer SHALL be able to pause and resume dispatch. Dispatch SHALL pause itself after an authentication failure or consecutive failed runs.

#### Scenario: Paused during a run
- **WHEN** the maintainer pauses while a run is in progress
- **THEN** nothing further is published or started until resumed.

### Requirement: Trusted runtime
Dispatch SHALL run only from a clean checkout of an accepted default-branch commit that changes only when the maintainer updates it.

#### Scenario: The checkout has local or unmerged code
- **WHEN** dispatch starts from it
- **THEN** it refuses before reading credentials.
