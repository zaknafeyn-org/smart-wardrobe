# ADR 0004 · Backend execution

Accepted for implementation · 2026-12-27

## Context

Quota updates, publish and purge require transactions across records.

## Decision

Use Postgres functions for atomic changes and Edge Functions for privileged IO. Defer a separate Node service.

## Consequences and review

Test function budgets early. Reconsider rendering strategy if device and hosted limits both fail.
