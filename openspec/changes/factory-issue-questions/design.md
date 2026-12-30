# Design

## Context

Approval is bound to the issue's title, body and paths, and rechecked before writing and publishing. Comments are not read. `waiting-scope` already lets a run rest without holding the worker slot. The publisher may be the maintainer's own account, and the repository is public.

## Goals / Non-Goals

**Goals:** a missing detail is asked and answered on the issue.

**Non-Goals:** questions once coding has started, free conversation, commands in comments, answers from people who are not maintainers.

## Decisions

- **Only discovery and the planner ask.** Nothing is lost by pausing there. The architect still handles technical questions during coding; what it escalates goes to a maintainer as before. Documentation issues with explicit paths use neither role, so they cannot ask.
- **The same run resumes**, in a new resting status `waiting-answer`. The one-attempt rule and daily limit see one run. It restarts from the current `main`, and an inferred file list is found again, because the answer can change which files are needed.
- **A new comment per question**, since GitHub does not notify about edits. A hidden marker with the run and round makes posting repeatable after a failure.
- **Who may answer:** logins in `FACTORY_MAINTAINERS`, in a comment after the question, not edited by anyone else. Factory comments are recognized by their marker, because they may come from the same account.
- **Answers are scope.** They pass the text policy and join the scope hash. Editing or deleting a used answer stops the run like an issue edit does. Later comments change nothing.
- **Two rounds**, then a maintainer takes over.
- **Editing the issue instead of answering** also works: the waiting run is cancelled and the new approved revision starts fresh. Withdrawing approval or closing the issue cancels it too.
- **Per-step status** replaces the non-goal in `factory-issue-status`. It uses fixed wording.

## Risks / Trade-offs

- A model could be steered into posting unwanted text → at most three questions of 300 characters, shown as code so mentions, links and HTML do nothing. Its tools read only the checkout of this public repository.
- The text policy is strict: an answer containing a word such as "role" stops the run → the comment says so and the maintainer can edit the issue.
- Any maintainer comment after the question counts as the answer → the question says this.
- A question posted from the maintainer's own account sends no notification → the runbook recommends a bot account.
