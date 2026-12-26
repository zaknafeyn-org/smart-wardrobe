## Context

Mobile browsers may hold multiple decoded RGBA copies. A desktop-only demo cannot establish the memory budget.

## Goals / Non-Goals

Exercise 1, 3 and 30 distinct layers using local alpha fixtures. Exclude auth and persistent user data.

## Decisions

Use a minimal React and Vite harness, Konva renderer and pure normalized serializer. Drive the same logical composition at two viewport sizes. Compare exported alpha and geometry against deterministic expectations. Measure pointer cancellation, undo and p95 frame time.

## Risks / Trade-offs

Reduce interactive resolution if memory pressure occurs and composite sequentially for export. Record missing hardware explicitly. If Konva fails after mitigation, compare alternatives before superseding ADR 0007.
