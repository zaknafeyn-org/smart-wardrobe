# Spec Delta

## MODIFIED Requirements

### Requirement: Draft-only publication
Only the coordinator SHALL publish one reviewed commit: for a manual run after explicit operator confirmation of that commit, and for a scheduled run on the authority of the current issue approval once review and local checks pass. It MAY also publish one separate branch that holds only pictures of the result and the hosting configuration. It SHALL reconcile existing branches and drafts before retrying and SHALL NOT mark a PR ready, merge, or trigger deployment.

#### Scenario: Branch push would start a host build
- **WHEN** the commit to publish does not turn off hosting builds for factory branches
- **THEN** the coordinator refuses before pushing anything.

#### Scenario: Publisher retries after an ambiguous response
- **WHEN** a push or draft creation may already have succeeded
- **THEN** the coordinator checks the remote state before retrying and does not create a duplicate draft or overwrite an unexpected head.

#### Scenario: A scheduled run passes its checks
- **WHEN** its approval is still current and dispatch is not paused
- **THEN** one draft is published without further confirmation and waits for the maintainer.

#### Scenario: The draft comes with pictures
- **WHEN** a pictures branch is published
- **THEN** it is not part of the reviewed commit or its pull request, and merging the draft adds no pictures to the default branch.
