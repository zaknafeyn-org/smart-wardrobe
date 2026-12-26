# ADR 0011 · Localization

Accepted for implementation · 2026-12-27

## Context

Seeded taxonomy translates but personal labels must retain meaning.

## Decision

Use i18next keys for defaults and persistent custom overrides. Avoid duplicating translated database rows.

## Consequences and review

Test locale switching after rename and detect ambiguous import labels.
