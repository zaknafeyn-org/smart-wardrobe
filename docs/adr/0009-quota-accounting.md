# ADR 0009 · Quota accounting

Accepted for implementation · 2026-12-27

## Context

Count-only limits ignore bytes and simultaneous requests can overcommit capacity.

## Decision

Reserve globally and per owner before writes, settle verified bytes and reconcile pending deletions.

## Consequences and review

Storage and SQL have no shared transaction. Test crashes between every step.
