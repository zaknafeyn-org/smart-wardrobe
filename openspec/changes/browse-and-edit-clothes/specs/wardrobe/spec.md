## ADDED Requirements

### Requirement: Revision-checked editing
An edit SHALL name the revision it was based on and SHALL fail without changing anything when the item changed since, and SHALL update the item, its tags and its colors in one transaction.

#### Scenario: Two sessions edit the same item
- **WHEN** a second session saves an edit based on an outdated revision
- **THEN** the save fails with a stale reason and the first session's values remain

### Requirement: Stable paging
Loading more items SHALL continue strictly after the last item of the current sort order using the complete sort tuple and the item id, and a change of filter or sort SHALL discard loaded pages and in-flight requests of the previous selection.

#### Scenario: Items share a sort value
- **WHEN** several items have the same created time and pages split between them
- **THEN** walking all pages yields every item exactly once

#### Scenario: Filters change while a request is in flight
- **WHEN** a filter changes before the previous response arrives
- **THEN** only results of the newest filter are shown

### Requirement: Session state
Filters, loaded batches, selection and scroll position SHALL persist while the member navigates elsewhere in the same session and SHALL be removed on sign-out.

#### Scenario: A different member signs in
- **WHEN** a member signs out and another signs in on the same browser
- **THEN** none of the previous filters or selection appear
