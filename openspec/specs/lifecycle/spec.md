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
