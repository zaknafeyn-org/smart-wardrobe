## ADDED Requirements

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
