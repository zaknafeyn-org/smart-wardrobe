# ADR 0003 · State ownership

Accepted for implementation · 2026-12-27

## Context

Server data and frequent gesture updates have different lifetimes.

## Decision

Choose TanStack Query for remote data, Zustand for editor interaction and React Hook Form for transient fields over a single Redux store.

## Consequences and review

Scope stores by owner. Test identity changes and never serialize transient selection.
