# Spec Delta

## Purpose

Show the visible result of a Factory change in its draft pull request.

## ADDED Requirements

### Requirement: Visible changes are shown in the draft
When a run changes the web app or its packages, the draft description SHALL contain a collapsed section with before and after pictures of the known screens that look different, each with its name, address and window size, and the commits they show.

#### Scenario: A screen changes
- **WHEN** the reviewed commit renders a known screen differently from its base
- **THEN** the draft shows both versions of that screen in the collapsed section.

#### Scenario: Nothing looks different
- **WHEN** no known screen differs
- **THEN** the draft says how many pictures were compared and that none differ.

#### Scenario: A screen no longer renders
- **WHEN** a known screen renders at the base but not at the reviewed commit
- **THEN** the draft names that screen.

#### Scenario: No interface code changed
- **WHEN** the run changes only documentation or tests
- **THEN** no pictures are made and the draft does not mention them.

### Requirement: Pictures come from a fixed, synthetic setup
Pictures SHALL be made without network access from a list of screens and synthetic data that belong to the factory. Neither the issue nor a model SHALL choose or change them.

#### Scenario: The issue asks for a particular picture
- **WHEN** issue text names a screen, address or data to capture
- **THEN** the list of screens and the data stay the same.

### Requirement: Only checked pictures are published
The coordinator SHALL publish only pictures it has decoded and encoded again within fixed limits on size and number, and SHALL NOT follow links or read other files left by the capture.

#### Scenario: The change leaves a link instead of a picture
- **WHEN** an expected file is a link, a special file or not a valid picture
- **THEN** it is treated as missing.

### Requirement: Pictures never decide a run
A missing or failed capture or upload SHALL NOT block a draft or count as verification, and the draft SHALL say that pictures are unavailable.

#### Scenario: The browser is missing on the host
- **WHEN** a run passes review and checks
- **THEN** the draft is published and says that no pictures could be made.
