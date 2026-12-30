# Spec Delta

## Purpose

Let the factory ask a maintainer for a missing detail on the issue and continue with the answer.

## ADDED Requirements

### Requirement: Questions before code
When an approved issue lacks a detail needed to choose files or specify behavior, the factory SHALL ask at most three questions in one new issue comment, show that it needs an answer, and write no code until answered. It SHALL ask in at most two rounds per run.

#### Scenario: Planning needs a detail
- **WHEN** discovery or planning asks a question
- **THEN** the issue shows `factory:needs-answer` and one new comment with the question, and other approved issues can proceed.

#### Scenario: Posting fails
- **WHEN** GitHub does not accept the question
- **THEN** a later wake posts it once, without running a model again.

#### Scenario: Still unclear after two rounds
- **WHEN** a third round would be needed
- **THEN** the run goes to a maintainer.

### Requirement: Only maintainers answer
The factory SHALL accept as an answer only comments written after the question by a trusted maintainer and not edited by anyone else.

#### Scenario: Someone else replies
- **WHEN** a person who is not a trusted maintainer comments
- **THEN** the run keeps waiting.

### Requirement: Answers join the approved scope
An accepted answer SHALL pass the same text policy as the issue, and the run SHALL continue only while the issue approval and the used answers are unchanged.

#### Scenario: A maintainer answers
- **WHEN** dispatch finds an acceptable answer
- **THEN** the same run resumes from the current default branch with the question and answer in its task, without counting as another run.

#### Scenario: An answer changes later
- **WHEN** a used answer is edited or deleted before the draft is published
- **THEN** nothing is published.

#### Scenario: The issue changes while waiting
- **WHEN** the issue is edited, closed or loses its approval
- **THEN** the waiting run is cancelled, and a newly approved revision can start.

### Requirement: Question text is inert
Published questions SHALL be length-limited and SHALL NOT produce mentions, links or markup. No other model output SHALL be posted in issue comments.

#### Scenario: A question contains a mention and a link
- **WHEN** it is posted
- **THEN** nobody is notified by the mention and the link is plain text.

### Requirement: Visible progress
The status comment SHALL name the current step of an active run, and the factory SHALL remove its status label after the draft is merged.

#### Scenario: Review starts
- **WHEN** a run moves from implementation to review
- **THEN** the same status comment says so.
