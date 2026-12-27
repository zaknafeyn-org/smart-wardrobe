## ADDED Requirements

### Requirement: Atomic publication with a matching preview

Publishing SHALL promote the draft together with a preview prepared for exactly that draft revision and its current garment images, require a name and at least one layer, and SHALL change nothing when any condition fails.

#### Scenario: A garment image is replaced after the preview was prepared

- **WHEN** a garment image changes between preparing the preview and publishing
- **THEN** publication is refused, the draft stays a draft and nothing is published

#### Scenario: A publication is retried after a lost answer

- **WHEN** the same publication is requested again after it succeeded
- **THEN** it reports the revision it produced and the outfit is counted once

### Requirement: Previews are accounted and retired

A preview SHALL be charged as stored bytes to the owner and the shared ceiling without using an item slot, SHALL be retired when it is replaced by a new publication, when its outfit is deleted or when it was never published, and SHALL be marked outdated when a garment it shows has a different image.

#### Scenario: An outfit is republished

- **WHEN** a published outfit is published again
- **THEN** the previous preview stops counting against the owner and its objects are deleted

#### Scenario: A garment image is replaced after publication

- **WHEN** a garment image of a published outfit is replaced
- **THEN** the grid shows the existing preview marked as outdated
