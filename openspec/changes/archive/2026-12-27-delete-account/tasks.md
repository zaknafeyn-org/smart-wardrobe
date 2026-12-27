## 1. Database and function

- [x] 1.1 begin / claim / finish functions, service role only
- [x] 1.2 Shared erasure logic and the `delete-account` function; cleanup resumes
- [x] 1.3 pgTAP incl. counters, sole admin, repeat safety; unit tests; mutation checks

## 2. App

- [x] 2.1 Delete screen: explanation, re-authentication, typed email, result states
- [x] 2.2 Strings en, uk, fr

## 3. Verify

- [x] 3.1 e2e: stale sign-in refused, wrong email refused, deletion of a member with garments, interrupted deletion finished by the cleanup (the sole-admin refusal and link removal are covered by pgTAP and unit tests, not e2e)
- [x] 3.2 Full pipeline, PROGRESS, archive
