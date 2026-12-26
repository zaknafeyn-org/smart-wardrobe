# ADR 0001 · Supabase on free infrastructure

Accepted for implementation · 2026-12-27

## Context

Firebase Storage requires billing and the domain has many relational references.

## Decision

Use Supabase Auth, Postgres and private Storage with Vercel for the web app. Exclude Firebase and mixed-provider storage.

## Consequences and review

Track actual capacity. Revisit before commercial use or sustained free-tier saturation.
