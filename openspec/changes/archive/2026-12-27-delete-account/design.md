## Decisions

- **Fresh verification is the age of the sign-in.** Google is the only real sign-in, so there is no password to re-enter. The access token's `amr` claim carries the time of the last sign-in; the function accepts five minutes. The screen sends the person through sign-in again when the age is over. Token refresh does not renew `amr`.
- **The email is typed.** Confirmation is the account email, compared case-insensitively on the server.
- **Idempotent phases, one lease.** Begin (status `deleting`, links removed) is safe to repeat. Storage removal lists the owner's folder and deletes until it is empty. Finish corrects global counters from the owner's own rows once (a marker prevents a repeat) and keeps the membership; deleting the authentication user removes it and everything it owns through the foreign keys, so the cleanup can always find an unfinished account. Deleting the authentication user is last; a repeat finds it gone.
- **Resume without a session.** After begin the person is signed out, so the scheduled cleanup claims `deleting` accounts under a lease and runs the same erasure.
- **Re-admission.** Deletion also removes the email from the allowlist, invitations and audit targets; coming back needs a new admission by an admin.
- **Audit.** `account.deletion_started` and `account.deleted` keep only the user id.
