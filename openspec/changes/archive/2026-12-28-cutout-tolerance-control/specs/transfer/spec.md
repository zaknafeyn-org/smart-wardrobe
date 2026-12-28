## ADDED Requirements

### Requirement: Import applies the tolerance control
The import review SHALL offer the background tolerance slider and the enclosed-areas option for the whole archive, SHALL update its sample previews while the slider moves, and SHALL use the chosen values for every row.

#### Scenario: A halo remains on the samples
- **WHEN** a member moves the slider in the import review
- **THEN** the sample photos update and every imported row uses that value

#### Scenario: A retry after a changed value
- **WHEN** a failed row is retried with the same values
- **THEN** it is uploaded again with the same operation and cannot create a second item
