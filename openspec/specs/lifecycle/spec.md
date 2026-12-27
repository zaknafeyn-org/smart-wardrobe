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

The service SHALL offer permanent removal only for archived garments, preview affected drafts, publications and links, require explicit consent, and change nothing when the dependency set it confirmed differs from the data at removal time.

#### Scenario: A purge would empty an outfit

- **WHEN** a purge would empty an outfit
- **THEN** the confirmation lists the outfit and links and approval deletes the empty outfit and revokes its links

#### Scenario: References change after the impact preview

- **WHEN** references change after the impact preview
- **THEN** the operation stops for a refreshed confirmation

#### Scenario: A garment used twice is purged

- **WHEN** an archived garment that is the only layer of one outfit and one of several layers of another is purged after confirmation
- **THEN** exactly the first outfit disappears and the other keeps its remaining layers with contiguous stacking

#### Scenario: A publication would empty but its draft keeps layers

- **WHEN** a purge empties a publication whose draft still has other layers
- **THEN** the publication and its preview are removed and the outfit remains as that draft

#### Scenario: An active garment

- **WHEN** permanent removal is requested for a garment that is not archived
- **THEN** it is refused and nothing changes

#### Scenario: A purge is repeated

- **WHEN** the same purge request is sent again after it succeeded
- **THEN** the first answer is returned and nothing further changes

#### Scenario: Layers are removed

- **WHEN** a purge removes a garment from a version that keeps other layers
- **THEN** the remaining layers close up their stacking, the outfit gets a new revision and an open editor is told its copy is stale

#### Scenario: A removed publication had a preview

- **WHEN** a purge removes a publication or deletes its outfit
- **THEN** the preview is retired and stops counting against the owner

#### Scenario: The garment's charge is released

- **WHEN** a purge succeeds
- **THEN** the owner's item count and bytes drop at once and the shared bytes drop once the objects are confirmed deleted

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
