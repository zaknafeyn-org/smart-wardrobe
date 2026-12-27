# lifecycle Specification

## Purpose

Preserve references through archive, replacement and deletion for Smart Wardrobe across mobile and desktop sessions.

## Requirements

### Requirement: Archive
Archived clothes SHALL remain charged indefinitely, visible with a badge in existing outfits and unavailable for new placements.

#### Scenario: The owner restores an archived garment
- **WHEN** the owner restores an archived garment
- **THEN** the same ID becomes selectable and previous links remain intact

#### Scenario: An item image changes aspect ratio
- **WHEN** an item image changes aspect ratio
- **THEN** all linked outfits contain-fit the new asset in its original frame and refresh previews

### Requirement: Purge
The service SHALL preview affected drafts, publications and links and require explicit consent for permanent removal.

#### Scenario: A purge would empty an outfit
- **WHEN** a purge would empty an outfit
- **THEN** the confirmation lists the outfit and links and approval deletes the empty outfit and revokes its links

#### Scenario: References change after the impact preview
- **WHEN** references change after the impact preview
- **THEN** the operation stops for a refreshed confirmation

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
