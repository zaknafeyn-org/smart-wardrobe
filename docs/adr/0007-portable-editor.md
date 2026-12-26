# ADR 0007 · Portable editor

Accepted for implementation · 2026-12-27

## Context

Layouts must survive device changes and library upgrades.

## Decision

Use Konva with pure normalized frame data and relational placements. Avoid persisting stage JSON or flattened-only exports.

## Consequences and review

Maintain transform parity tests. Revisit on failed physical-device performance trials.
