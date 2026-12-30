## MODIFIED Requirements

### Requirement: Common color swatches when editing

Every wardrobe common-color checkbox group, including item edit and the filter sheet, SHALL display swatches in place of visible color names and SHALL retain each translated color name as the checkbox's accessible name and pointer tooltip.

#### Scenario: Choosing a common color

- **WHEN** a user opens the item edit view or the wardrobe filter sheet
- **THEN** each common-color option shows a swatch to the right of its checkbox instead of visible name text, with a square swatch for solid colors
- **AND** hovering over the option shows the translated color name

#### Scenario: Multicolor

- **WHEN** the Multicolor checkbox is shown
- **THEN** its swatch is a round gradient of several colors

#### Scenario: Using a screen reader

- **WHEN** a screen reader reaches a common-color checkbox
- **THEN** it announces the translated color name and whether the checkbox is selected

#### Scenario: Filtering by common colors

- **WHEN** a user selects multiple common colors and a season in the wardrobe filter sheet
- **THEN** results match any selected common color and must also match the selected season, as before
