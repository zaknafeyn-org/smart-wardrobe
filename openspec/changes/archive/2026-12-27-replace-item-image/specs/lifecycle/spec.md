## ADDED Requirements

### Requirement: Image replacement

Replacing an item's image SHALL keep the item's identity and all its references, SHALL change the owner's charged bytes by the difference between the new and the old image, SHALL keep the old image's physical capacity charged until its objects are confirmed deleted, and SHALL fail without changes when the item's image changed since the replacement began.

#### Scenario: An item's image is replaced

- **WHEN** the owner replaces the image of an item
- **THEN** the item keeps its ID and fields, shows the new image, and the old image is deleted afterwards

#### Scenario: Two replacements race

- **WHEN** two replacements of the same item finalize
- **THEN** exactly one succeeds and the other fails with a conflict without changing the item

#### Scenario: The old objects cannot be deleted yet

- **WHEN** the old image's objects are still present after a replacement
- **THEN** global capacity stays charged for them and cleanup retries
