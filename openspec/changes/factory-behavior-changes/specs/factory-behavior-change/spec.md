# Spec Delta

## Purpose

Deliver behavior changes from approved issues as a draft that carries its own reviewed specification.

## ADDED Requirements

### Requirement: Specification before implementation
For an approved issue that changes behavior, the factory SHALL write an OpenSpec change that passes strict validation before implementing it, without waiting for a separate approval.

#### Scenario: An improvement issue
- **WHEN** an approved issue asks for different behavior inside its resolved edit scope
- **THEN** the draft contains the proposal, spec delta, tasks, code and tests.

#### Scenario: The scope is unclear
- **WHEN** the request cannot be specified without a product decision, or needs a requirement removed
- **THEN** no code is written and the run goes to a maintainer with the question.

### Requirement: Factory specification writes are confined
A factory run SHALL write specification files only in its own new change directory and SHALL NOT edit or archive baseline specs or other changes.

#### Scenario: An agent writes a baseline spec
- **WHEN** the diff touches any other OpenSpec file
- **THEN** the run is refused.

### Requirement: Proposal and code are reviewed together
The independent reviewer SHALL judge the specification against the approved issue and the code against the specification, and either mismatch SHALL block the draft.

#### Scenario: The proposal adds unrequested behavior
- **WHEN** the specification goes beyond the issue
- **THEN** the review blocks publication.

### Requirement: One bounded repair
Failing acceptance checks SHALL allow at most one repair by the implementer, after which the changed head SHALL be reviewed and checked again.

#### Scenario: Checks still fail
- **WHEN** the repaired change fails a check
- **THEN** the run is blocked and nothing is published.
