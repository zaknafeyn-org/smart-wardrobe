## ADDED Requirements

### Requirement: Import offers background removal
The import review SHALL, before any write, preview the background removal on sample photos of the archive with the original beside the result and offer one switch, on by default, to keep every photo's background instead. Each imported row SHALL report whether its background was removed, kept or could not be removed.

#### Scenario: An archive of photos on a plain wall is opened
- **WHEN** an archive whose photos have plain backgrounds is opened for import
- **THEN** the review shows samples without their background beside the originals and the switch is on

#### Scenario: A member keeps the backgrounds
- **WHEN** the member turns the switch off and starts the import
- **THEN** every photo is stored as it is and nothing is cut

#### Scenario: One photo cannot be separated
- **WHEN** one photo of the archive has a busy background
- **THEN** that row imports unchanged, its result says the background could not be removed, and the other rows are unaffected

#### Scenario: A failed row is retried
- **WHEN** a failed row is retried with the same switch position
- **THEN** it is uploaded again with the same operation and cannot create a second item
