# ADR 0010 · Public projections

Accepted for implementation · 2026-12-27

## Context

Different audiences need different details while links follow current publications.

## Decision

Use independent revocable token digests and response allowlists with checked flattened image delivery. Avoid a public bucket.

## Consequences and review

Each fetch consumes capacity. Test cache behavior, expiration and field omissions.
