## ADDED Requirements

### Requirement: Frame and background

The editor SHALL offer the 4:5, 1:1 and 5:4 ratios and a white, transparent or custom `#RRGGBB` background independent of the theme; changing the ratio SHALL keep layer centers, SHALL NOT stretch a garment and SHALL NOT make a layer larger than the frame.

#### Scenario: The ratio changes from portrait to landscape

- **WHEN** the ratio changes from 4:5 to 5:4
- **THEN** every layer keeps its center and proportions and is never larger than the frame

#### Scenario: A malformed background is supplied

- **WHEN** a background that is not `#RRGGBB` or transparent is supplied
- **THEN** it is rejected and the previous background stays

### Requirement: Sharing fallback

Sharing an exported image SHALL use the native share sheet only from a fresh user action and SHALL offer a download whenever sharing is unavailable or refused.

#### Scenario: Native sharing is unavailable

- **WHEN** the browser cannot share files
- **THEN** the member can download the prepared image instead
