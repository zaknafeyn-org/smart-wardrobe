# composer Specification

## Purpose

Compose portable freeform looks for Smart Wardrobe across mobile and desktop sessions.

## Requirements

### Requirement: Placement
The editor SHALL enforce one layer per garment and at most 30 layers, preserving normalized geometry and layer order.

#### Scenario: A garment already selected is picked again
- **WHEN** a garment already selected is picked again
- **THEN** no duplicate appears and the same garment remains available in other outfits

#### Scenario: The composition opens on another viewport
- **WHEN** the composition opens on another viewport
- **THEN** relative centers, proportions, rotation and stacking match

### Requirement: Editing
The editor SHALL support drag, proportional resize, rotate, pinch, flip, stacking, removal, undo, redo, guides, zoom and pan.

#### Scenario: A two-finger rotation ends and undo is tapped
- **WHEN** a two-finger rotation ends and Undo is tapped
- **THEN** the entire gesture reverts in one action

#### Scenario: A user exports a transparent composition
- **WHEN** a user exports a transparent composition
- **THEN** PNG preserves alpha, JPEG uses a matte and neither output includes editor controls
