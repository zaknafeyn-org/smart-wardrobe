# Spec Delta

## MODIFIED Requirements

### Requirement: Release record
An operator-started release SHALL be started manually for a chosen commit and SHALL produce a record of the commit, the migration state, the check results, the backup reference supplied by the operator, the changelog since the previous release and the rollback steps. Production changes made by that release SHALL wait for explicit approval after the record exists. Automatic web deployment on merge is governed by the merge requirements.

#### Scenario: A release is requested for a commit
- **WHEN** an operator starts the release for a commit
- **THEN** every check runs on that commit and the record is produced before any approval is requested

#### Scenario: A check fails
- **WHEN** any check fails
- **THEN** no approval is requested and no production step runs

## ADDED Requirements

### Requirement: Merge is a release
Reaching the default branch SHALL be treated as a production release. A change SHALL reach it only through a pull request whose required checks passed on an up-to-date head, merged by a maintainer's decision.

#### Scenario: Checks have not passed
- **WHEN** a pull request's required check is failing, pending or out of date
- **THEN** the repository refuses the merge.

### Requirement: No unattended merge
Software agents SHALL NOT merge into the default branch without a maintainer's decision for that change.

#### Scenario: A factory draft is verified
- **WHEN** a factory draft is reported verified
- **THEN** it stays unmerged until a maintainer decides to merge it.
