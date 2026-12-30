# Spec Delta

## ADDED Requirements

### Requirement: Common color swatches when editing
The edit view SHALL present each common color as a color swatch in place of its visible name, and SHALL keep the translated name as the control's accessible name and pointer tooltip.

#### Scenario: Choosing a common color
- **WHEN** an owner opens the edit view
- **THEN** each common color shows a checkbox followed by its swatch, and hovering shows the color name.

#### Scenario: Multicolor
- **WHEN** the multicolor option is shown
- **THEN** its swatch is a round gradient of several colors.

#### Scenario: Using a screen reader
- **WHEN** a screen reader reaches a common color
- **THEN** it announces the translated color name and whether it is selected.
