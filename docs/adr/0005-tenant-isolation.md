# ADR 0005 · Tenant isolation

Accepted for implementation · 2026-12-27

## Context

Possession of a Google account alone grants no wardrobe rights.

## Decision

Gate membership, enforce RLS and composite foreign keys, isolate admin operations from private content reads. Reject UI-only checks.

## Consequences and review

Every migration includes negative tests. Revisit ownership before collaborative wardrobes.
