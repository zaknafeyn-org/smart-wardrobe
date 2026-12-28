## Context

CI already runs unit, database, integration and browser checks against a local stack and never receives production credentials. Phase 14 adds what a first production release needs on top, without deploying.

## Goals / Non-Goals

**Goals:** scripted, repeatable rehearsals; a guard against previews reaching production; a manual workflow whose only production-touching job sits behind an approval gate; a runbook with rollback.

**Non-Goals:** performing a release, creating hosting projects, load testing beyond a bundle budget, device tests.

## Decisions

1. **Plain Node scripts under `scripts/release/`**, no new dependency. Pure logic (guard, budget, record) is exported and tested with `node --test`; side-effect scripts only wrap it.
2. **Guard** (`guard-env`): fails when a `VITE_*` name looks like a service or secret key or its value is a service-role JWT or `sb_secret_` key; when `VERCEL_ENV` is `preview` and the Supabase address contains the production project reference (`PRODUCTION_SUPABASE_REF`); and, for production, when the address is not https. Run in the Vercel build command before building.
3. **Bundle scan and budget**: scan built files for secret patterns and local addresses; budget the gzip size of the entry script and the total, with limits recorded from the measured build plus a margin.
4. **Upgrade rehearsal**: reset the local database to the previous release's last migration, insert synthetic rows, apply the remaining migrations, check the rows, then compare a schema dump of the upgraded database with a fresh reset.
5. **Restore rehearsal**: synthetic data and a stored object, a SQL data dump plus downloaded objects, a wipe by reset, restore, then compare counts, row digests and object digests.
6. **Release workflow**: `workflow_dispatch` only, inputs for the commit, the previous release reference and the operator's backup reference. Job one (no secrets) checks out the commit, runs all checks and rehearsals and uploads the record. Job two uses a protected environment so it waits for approval; its steps are the operator-controlled ones (verify capacity, confirm backup, apply migrations, publish functions, promote web). It is not run by this change.
7. **Changelog**: generated from conventional commit subjects between the previous release reference and the chosen commit.

## Risks / Trade-offs

- The workflow's production job cannot be exercised locally; it is reviewed, linted as YAML and its steps are mirrored in the runbook, but a first real run remains to be observed.
- The restore rehearsal covers the local stack, not hosted Supabase backups.

## Open Questions

None.
