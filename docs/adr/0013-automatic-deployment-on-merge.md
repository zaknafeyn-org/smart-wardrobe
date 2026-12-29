# ADR 0013 · Every merge to main is a release

Accepted · 2026-12-29 · Supersedes the manual-promotion part of [ADR 0012](0012-verification-and-releases.md)

## Context

ADR 0012 chose a manual, tested-SHA release over automatic production deployment. That is not how the project runs. Vercel's Git integration deploys pushes to `main`: the public site contained code from `main` although the `release` workflow had never run and no `production` environment or secrets existed. Deployment does not wait for CI on `main`.

## Decision

Keep automatic deployment. A merge to `main` is a production release of the web app, database migrations and Edge Functions, and is treated as one.

- `main` changes only through a pull request whose required `ci` check passed on an up-to-date head. The pull request check is the release gate, because nothing checks between merge and deployment.
- A maintainer decides each merge. That decision is the release approval.
- Merged code must work with the schema and functions already in production. Ship database changes as expand then contract: apply the compatible change first, merge the code that needs it afterwards.
- Supabase's GitHub integration deploys to production from `main` (directory `.`): a merge applies new migrations and deploys the Edge Functions declared in `supabase/config.jsonc`. Vercel and Supabase act on the same merge with no ordering between them, so expand and contract need separate merges.
- The `release` workflow remains available for a proven, recorded release. It is no longer the only route for the web app, the database or functions.
- Factory draft branches still build nothing (`git.deploymentEnabled` is `false` for `factory/**`).

## Unattended merging

Software agents, including the factory, do not merge on their own. Allowing it needs a new accepted ADR showing all of these working:

1. The required `ci` check and up-to-date branches are enforced by a ruleset the merging identity cannot bypass or edit.
2. A separate bot identity with no other production access, plus a tested switch that stops merging.
3. Independent review by the other provider and verification bound to the exact head being merged.
4. A positive allowlist of low-risk paths. Authentication, access policies, migrations, functions, storage, sharing, privacy, quotas, deletion, dependencies, CI, hosting configuration and factory code always need a maintainer.
5. A health check of the deployed site after each merge, with a rehearsed rollback, and no further merge until it passes.
6. A limit of one merge at a time and a daily cap.

## Consequences and review

- Releases are quick and frequent, but there is no approval step after merging. A bad merge reaches users at once.
- Web rollback: promote the previous deployment in Vercel, then revert on `main`. Database changes need a corrective migration; reverting the commit does not undo an applied one.
- No backup is taken before a merge applies a migration. Take one by hand before merging a change to `supabase/migrations`.
- The `protect-main` ruleset enforces the `checks` status on an up-to-date head, with no bypass (verified 2026-12-29).
- Revisit when accounts beyond the personal circle depend on the service, or after a merge causes an outage or data problem.
