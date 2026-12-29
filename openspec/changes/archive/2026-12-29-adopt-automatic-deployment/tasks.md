# Tasks

## 1. Record the decision

- [x] 1.1 Add ADR 0013, mark ADR 0012 as partly superseded, and correct the release, testing, architecture, plan and agent documents; verify formatting, strict validation and that no current document still promises manual-only deployment.

## 2. Maintainer settings

- [x] 2.1 Require the `checks` status and up-to-date branches in the `protect-main` ruleset; verify with `gh api repos/zaknafeyn-org/smart-wardrobe/rules/branches/main`.
- [x] 2.2 Check Supabase's GitHub integration "Deploy to production" setting and record it in ADR 0013 and `docs/RELEASE.md`.
- [x] 2.3 Confirm in Vercel that the current production deployment came from `main` through Git, and record it in `docs/PROGRESS.md`.
