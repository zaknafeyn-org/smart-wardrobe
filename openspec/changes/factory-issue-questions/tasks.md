# Tasks

## 1. Asking

- [x] 1.1 Let discovery and the planner return bounded questions and rest the run as `waiting-answer`; test both roles, the round limit and that other issues proceed.
- [x] 1.2 Post one inert question comment and the `factory:needs-answer` label through the broker; test refused bodies, retry after a failed post and no duplicates.

## 2. Answering

- [x] 2.1 Read comments and accept only maintainer answers after the question; test strangers, foreign edits, factory comments and incomplete reads.
- [x] 2.2 Bind answers into scope and resume from dispatch and `pilot recover`; test the text policy, changed or deleted answers, issue edits and withdrawn approval.

## 3. Status and runbook

- [x] 3.1 Show the current step and clear the label after a merge; test both.
- [x] 3.2 Update the runbook and record evidence in `docs/PROGRESS.md`.

## 4. Live evidence

- [ ] 4.1 After merge and updating the dispatch checkout, answer one real question on an approved issue and record that the run resumed.
