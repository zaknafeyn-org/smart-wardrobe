# Design

## Context

`orchestrate.mjs` stops when the implementer or reviewer reports a behavior change without an accepted OpenSpec change, and issue runs never have one. The policy denies `openspec/`. Models have file tools only, so they cannot format or run tests.

## Goals / Non-Goals

**Goals:** feature and improvement issues end in a reviewable draft.

**Non-Goals:** approval step between proposal and code, archiving, new models or tools for agents, sensitive areas, merging.

## Decisions

- **A planning step** runs when the resolved edit scope includes anything but documentation. Resolve explicit or inferred paths first when `factory-infer-issue-paths` is available. The coordinator creates `openspec/changes/factory-issue-<n>/` with the pinned CLI; the planner, on the implementer's provider so the reviewer stays independent, can write only there. It may answer "no behavior change" and write nothing, or escalate.
- **The issue approval is the acceptance.** The maintainer asked for no separate approval; the merge remains the decision on both spec and code. An edit to the issue still invalidates the run.
- **Its own directory is exempt** from the 10-file and 300-line limits, but capped separately. Everything else keeps the current policy and resolved edit scope, which must cover tests and translations when needed. Explicit scopes may name directories, but inferred scopes list exact files.
- **Formatting by the coordinator:** run the repository's formatter on changed files in the no-network sandbox before committing. Agent-written code otherwise fails `format`.
- **One repair round** with the failing output, then review and checks again on the new head.
- **Word filter:** ignore the issue forms' fixed headings as needed, building on the exact compatibility heading handling in `factory-infer-issue-paths`. Still judge everything the reporter typed.

## Risks / Trade-offs

- A model writes both the requirement and the code, and may specify what it finds easy → other-provider review against the issue text, and the maintainer reads the spec delta first.
- Browser tests run only in CI, after publication → a draft can be published and then stay unverified; no automatic fix.
- Roughly two or three times the model usage of a documentation run; an estimate until measured.
- A merged draft leaves an unarchived change → the maintainer archives it, as for #23.
