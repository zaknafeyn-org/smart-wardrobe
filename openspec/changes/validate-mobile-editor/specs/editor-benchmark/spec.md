## ADDED Requirements

### Requirement: Repeatable mobile editor measurements
The harness SHALL expose deterministic fixtures for viewport and resource tests.

#### Scenario: Portable frame
- **WHEN** a three-layer composition is saved at phone width and reopened at desktop width
- **THEN** each projected center differs from its expected position by at most one CSS pixel and rotation and layer order match

#### Scenario: Stress export
- **WHEN** a tester loads thirty layers and exports a transparent PNG at 2048 pixels on its longest side
- **THEN** the harness reports completion or failure, duration and device details for the evidence log
