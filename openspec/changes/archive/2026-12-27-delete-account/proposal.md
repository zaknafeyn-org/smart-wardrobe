## Why

A person must be able to leave and take their data with them. The operations spec requires permanent self-deletion after fresh verification and confirmation, resumable after interruption, with the sole admin protected.

## What Changes

- A "Delete account" screen in Profile: explains what goes, requires a sign-in within the last five minutes and typing the account email, then deletes.
- A `delete-account` edge function verifies the caller's token, the age of the sign-in (the `amr` timestamp) and the typed email, then runs the erasure.
- Erasure order: the membership becomes `deleting` (sessions end, private reads fail, public links become unavailable, links are removed); stored objects are deleted through the Storage API and confirmed gone; the global counters are corrected and every record is removed in one transaction (also dropping the email from the allowlist and open invitations); finally the authentication identity is deleted.
- Every step is idempotent and the scheduled cleanup resumes any account left in `deleting`.
- The sole active admin cannot delete until another admin exists.

## Impact

Baseline requirement referenced: Account removal (operations), Session teardown (access). New migration, edge function, pgTAP, unit and e2e tests, strings in en, uk and fr.
