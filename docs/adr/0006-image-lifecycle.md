# ADR 0006 · Image lifecycle

Accepted for implementation · 2026-12-27

## Context

Transparent assets need efficient delivery on phones.

## Decision

Optimize locally to WebP and a thumbnail, discard originals and upload immutable versioned objects. Avoid paid image transformation services.

## Consequences and review

Re-editing starts from the optimized copy. Verify alpha and keep external originals with the user.
