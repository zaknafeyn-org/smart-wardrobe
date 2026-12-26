# ADR 0002 · Workspace boundaries

Accepted for implementation · 2026-12-27

## Context

Editor math and image pipelines need isolated tests and the backend evolves with the client.

## Decision

Use pnpm and Turborepo with feature folders and dependency checks. Avoid separately versioned repositories.

## Consequences and review

Cache only deterministic outputs. Simplify packages that have no real boundary.
