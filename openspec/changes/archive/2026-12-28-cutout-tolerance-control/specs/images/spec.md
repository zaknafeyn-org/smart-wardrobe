## ADDED Requirements

### Requirement: Background tolerance control
When a background has been removed, the review SHALL offer a slider for how close a colour must be to the background colour to be removed, from the exact colour to nearby colours including soft shadows, SHALL start it at the automatically chosen value, and SHALL let the person return to that value. The preview SHALL follow the slider while it moves, and the stored image SHALL use the final value.

#### Scenario: A halo remains around a garment
- **WHEN** a person moves the slider toward nearby colours
- **THEN** the preview shows more of the halo and shadow removed while the slider moves

#### Scenario: The slider returns to the automatic value
- **WHEN** a person chooses to return to the automatic value
- **THEN** the preview and the stored image use the value the app first chose

#### Scenario: Each row of a batch keeps its own value
- **WHEN** a person adjusts one row of a batch
- **THEN** the other rows keep their own values

### Requirement: Enclosed background areas
The review SHALL offer, off by default, to remove every area of the background colour including areas enclosed by the garment, and SHALL show its effect in the preview before it is stored.

#### Scenario: A hole in the garment shows the wall
- **WHEN** a person turns the option on for a garment with a closed area of the background colour
- **THEN** that area becomes transparent in the preview and in the stored image

#### Scenario: The option is off
- **WHEN** the option is off
- **THEN** areas of the background colour enclosed by the garment are kept
