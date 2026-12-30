# Spec Delta

## MODIFIED Requirements

### Requirement: Declared paths come from the approved issue
Dispatch SHALL use paths declared in the approved issue when provided. Otherwise it SHALL use a bounded, read-only model pass to identify the exact files needed and validate and freeze that list before implementation. Dispatch SHALL apply the same low-risk policy as a manual run.

#### Scenario: Explicit paths are valid
- **WHEN** an approved issue provides valid paths
- **THEN** dispatch uses those paths without invoking a scope-discovery model.

#### Scenario: Paths are omitted
- **WHEN** an approved issue has no paths section or leaves it blank, including the issue form’s no-response placeholder, and the request passes the text policy
- **THEN** dispatch asks the model to inspect the trusted base and propose exact existing and intended new files, including any needed tests.

#### Scenario: Paths are missing or refused
- **WHEN** a nonblank paths section other than the form’s no-response placeholder cannot be parsed as paths, or the issue text or explicit paths fail policy
- **THEN** no model runs, the reason is reported and the next issue is considered.

#### Scenario: No safe exact file list is found
- **WHEN** discovery cannot establish a safe scope, or returns a malformed, empty, over-limit, broad or disallowed list
- **THEN** no implementation starts and the issue is referred to a maintainer.

#### Scenario: The implementer needs another file
- **WHEN** the diff touches a file outside the frozen scope
- **THEN** the coordinator refuses the diff and does not infer a wider scope or publish it.

### Requirement: No overlapping drafts
Dispatch SHALL NOT start implementation on paths that overlap those of an open factory draft. It SHALL preserve a valid inferred list while waiting for an overlap to clear.

#### Scenario: An approved issue touches a file already in a draft
- **WHEN** another issue is waiting with separate paths
- **THEN** dispatch skips the overlapping issue without attempting implementation and considers the other.

#### Scenario: Inference discovers an overlap
- **WHEN** a scope-discovery pass proposes files that overlap an open factory draft
- **THEN** dispatch reports the overlap and defers implementation without holding the worker slot or rerunning discovery, and rechecks approval and overlap before continuing.
