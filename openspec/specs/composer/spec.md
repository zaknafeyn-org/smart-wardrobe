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

### Requirement: Garment picker
The editor SHALL offer only active garments for placement, SHALL select the existing layer when a placed garment is picked again, and SHALL refuse new placements at the layer limit.

#### Scenario: A placed garment is picked on a touch screen
- **WHEN** a member taps a garment that already has a layer
- **THEN** that layer becomes selected and no second layer is created

#### Scenario: Thirty layers exist
- **WHEN** the composition has thirty layers
- **THEN** the picker states the limit and adds nothing

### Requirement: Control parity
Every editing action available by gesture SHALL also be available through labeled buttons and, on desktop, keys, and each discrete action SHALL be one undo step.

#### Scenario: A layer is rotated with the control
- **WHEN** a member rotates a layer with its rotate control and then presses Undo
- **THEN** the rotation reverts in one step

### Requirement: View navigation
Gestures on empty canvas SHALL pan and zoom the view without changing any layer, and a tap on empty canvas SHALL deselect.

#### Scenario: Two fingers pinch empty canvas
- **WHEN** two fingers pinch on empty canvas
- **THEN** the view zooms about their midpoint and every layer keeps its normalized geometry
