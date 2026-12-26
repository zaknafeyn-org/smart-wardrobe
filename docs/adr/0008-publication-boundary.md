# ADR 0008 · Publication boundary

Accepted for implementation · 2026-12-27

## Context

Autosave must never expose unfinished changes.

## Decision

Separate draft and published versions, compare revisions and promote atomically. Keep live garment references.

## Consequences and review

Preview invalidation spans affected outfits. Check stale editor conflicts and version races.
