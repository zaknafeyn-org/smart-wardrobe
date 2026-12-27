# workspace-tooling Specification

## Purpose

Provide a reproducible monorepo with pinned tools, a local-only backend and enforced import boundaries so every change is verified the same way.

## Requirements

### Requirement: Reproducible workspace

The repository SHALL install from a lockfile with pinned Node, pnpm and CLI versions and expose root scripts for format, lint, type check, test, build, database reset, type generation and end-to-end smoke checks.

#### Scenario: Clean clone

- **WHEN** a contributor installs with a frozen lockfile and runs build and unit tests without production secrets
- **THEN** both succeed

#### Scenario: Database reset twice

- **WHEN** the local database is reset from migrations twice in a row and types are regenerated
- **THEN** both resets succeed and generated types equal the committed file

### Requirement: Enforced boundaries

Lint SHALL reject framework or Supabase imports in `domain`, and Supabase client imports in React components.

#### Scenario: Forbidden import

- **WHEN** a component imports the Supabase client directly
- **THEN** lint fails
