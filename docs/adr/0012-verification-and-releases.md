# ADR 0012 · Verification and releases

Accepted for implementation · 2026-12-27 · Manual web promotion superseded by [ADR 0013](0013-automatic-deployment-on-merge.md)

## Context

A small private deployment still handles private photos and irreversible deletions.

## Decision

Use local integration tests, isolated previews and a manual tested-SHA release over automatic production deployment.

## Consequences and review

Keep restore evidence, backward compatibility and human device checks before release.
