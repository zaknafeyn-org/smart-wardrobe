# Factory runbook

The first part covers the read-only dry run. The [draft PR pilot](#draft-pr-pilot) is separate and operator-started. [Scheduled dispatch](#scheduled-dispatch) is an opt-in layer that runs the pilot for approved issues.

## Dry run

From the repository, using the pinned project Node runtime:

```sh
node scripts/factory/cli.mjs status
node scripts/factory/cli.mjs submit direct 'Add a regression test for the wardrobe grid'
node scripts/factory/cli.mjs submit openspec factory-dry-run-intake
```

Run `submit` as the local operator who owns the state directory. It only records a request; it does not start a job or write to GitHub. OpenSpec submissions must name an active change in this checkout, not an archived change or a path. Do not put secrets or private data in request text. Status shows IDs and kinds, not request bodies.

State defaults to `$XDG_STATE_HOME/smart-wardrobe-factory`, or `~/.local/state/smart-wardrobe-factory` if unset. Set `FACTORY_STATE_DIR` to use a disposable or relocated directory outside the repository. Keep it accessible only to the operator.

## Read-only GitHub intake

Provide `FACTORY_GITHUB_TOKEN` out of band: use a fine-grained token limited to `zaknafeyn-org/smart-wardrobe` with **Issues: read-only** and the default **Metadata: read-only**. Do not reuse the interactive `gh` login, grant write scopes, or put credentials in the checkout. Set `FACTORY_MAINTAINERS` to a comma-separated list of trusted GitHub logins. An empty list authorizes nobody.

Run `node scripts/factory/cli.mjs tick` to poll once. A trusted maintainer must apply `factory:ready` after the latest title/body edit; if approval and an edit share a timestamp, remove and reapply the label after the timestamp advances. A failed or expired poll reports stale eligibility, never current authorization. The only network operation is a read-only GraphQL query to GitHub's API. Intake does not retain GitHub issue bodies, follow links, run models, or perform GitHub writes. Status omits local request bodies; diagnostics omit credentials and raw GitHub responses.

## Pi preflight

Keep project Node **22.18.0** for the coordinator and use a separate pinned Node **22.19 or newer** for Pi **1.11.0**. Set `FACTORY_PI_NODE` to the absolute path of Pi's Node binary, `FACTORY_PI_ENTRY` to the absolute path of the pinned release's JavaScript CLI entry (the target of that release's `node_modules/.bin/pi`), and `FACTORY_PI_PROFILE` to a dedicated private directory outside the repository. Do not point it at the interactive Pi profile.

Run `node scripts/factory/cli.mjs doctor` with the service environment. It checks state access, launches only `pi --version` with a restricted environment, and checks GitHub issues read access. It does not check model credentials or dispatch a model.

## Opt-in systemd user timer

Copy the `.service` and `.timer` from `scripts/factory/systemd/` to `~/.config/systemd/user/`. Create `~/.config/smart-wardrobe-factory/service.env` with mode `0600`. In addition to the credential, maintainer list, and Pi settings above, define `FACTORY_NODE` (absolute project Node executable), `FACTORY_CLI` (absolute path to `scripts/factory/cli.mjs`), and `FACTORY_STATE_DIR` (absolute private state directory). Use normal systemd `EnvironmentFile` assignments, not shell commands.

```sh
systemctl --user daemon-reload
systemd-run --user --wait --pipe --collect \
  -p "EnvironmentFile=$HOME/.config/smart-wardrobe-factory/service.env" \
  /absolute/project/node /absolute/repository/scripts/factory/cli.mjs doctor
systemctl --user start smart-wardrobe-factory.service
systemctl --user enable --now smart-wardrobe-factory.timer
systemctl --user list-timers smart-wardrobe-factory.timer
journalctl --user -u smart-wardrobe-factory.service
```

Substitute actual paths and enable the timer only after `doctor` and the first tick succeed. The timer schedules every ten minutes; the oneshot unit does not start twice concurrently and times out after 60 seconds. A SQLite lease also declines overlapping manual ticks and expires after 90 seconds if a process is killed. Check the user manager's login/boot behavior before relying on unattended scheduling.

To pause, run `systemctl --user disable --now smart-wardrobe-factory.timer` and wait for any active service or manual poll to exit. To back up or move, copy the **whole state directory** while stopped, including any SQLite companion files. Keep the environment file and credentials out of the backup and provision read-only credentials on the new host. Reconfigure absolute paths, run `doctor`, run a complete tick to make eligibility current, and enable only the new timer. On another scheduler, invoke the same `tick` every ten minutes with a 60-second timeout.

## Draft PR pilot

One maintainer-selected work item at a time: implement, independent review by the other provider, checks on a fresh checkout, then a draft PR after a separate confirmation. Only [scheduled dispatch](#scheduled-dispatch), when you enable it, starts it by itself; `tick` never does. It cannot merge, mark a PR ready, deploy or change repository settings.

### Host requirements

Linux with `bwrap`, a systemd user manager (`systemd-run --user --scope`), `git`, corepack with the pinned pnpm, and the runtimes from [Pi preflight](#pi-preflight). If the sandbox cannot be created, the pilot refuses to start.

| Process                   | Sees                                                                                     | Network                                                      |
| ------------------------- | ---------------------------------------------------------------------------------------- | ------------------------------------------------------------ |
| Pi or Claude Code         | its dedicated profile, one workspace, the factory tools                                  | the selected provider's hosts, through an allowlisting proxy |
| Model tools               | list, search, read; write and replace for the implementer only, all inside the workspace | none: there is no shell or network tool                      |
| Acceptance checks         | a fresh checkout and the pinned Node and pnpm                                            | none                                                         |
| Coordinator and publisher | the host, the state directory and, for `publish`/`verify`, the publisher token           | git and GitHub                                               |

The coordinator is trusted and not sandboxed. It installs check dependencies from the lockfile with `--ignore-scripts`, which may download packages missing from the pnpm store.

### Configuration

Keep pilot settings apart from `service.env` so the poller gets no new access. Create `~/.config/smart-wardrobe-factory/pilot.env` (mode `0600`) with `FACTORY_GITHUB_TOKEN` (the read-only token), `FACTORY_MAINTAINERS`, `FACTORY_STATE_DIR`, `FACTORY_PI_NODE`, `FACTORY_PI_ENTRY`, `FACTORY_PI_PROFILE`, and `FACTORY_PUBLISH_TOKEN_FILE`. For the optional Claude Code fallback add `FACTORY_CLAUDE_BIN` (the real binary, `readlink -f "$(command -v claude)"`) and `FACTORY_CLAUDE_PROFILE` (a dedicated directory). All paths are absolute.

Log in to both providers in the **factory** profiles; do not copy credentials from your interactive ones:

```sh
"$FACTORY_PI_NODE" "$FACTORY_PI_ENTRY" --agent-dir "$FACTORY_PI_PROFILE" auth login anthropic
"$FACTORY_PI_NODE" "$FACTORY_PI_ENTRY" --agent-dir "$FACTORY_PI_PROFILE" auth login openai-codex
CLAUDE_CONFIG_DIR="$FACTORY_CLAUDE_PROFILE" claude auth login
```

Set `{"transport": "sse"}` in `$FACTORY_PI_PROFILE/settings.json` so OpenAI traffic uses plain HTTPS through the proxy. Model runs consume your provider plans; confirm that use is acceptable before the first run.

Role models (`scripts/factory/pilot/roles.mjs`): implementer and reviewer are GPT-6.2 Sol (low thinking) and Claude Sonnet 4.6, always on opposite providers. The architect runs only when a role asks, at most once per run, on the asker's own provider. Triage, classification and checks use no model.

### Publisher identity and protection

`publish` and `verify` need a second fine-grained token, preferably from a dedicated bot account, limited to this repository: **Contents** and **Pull requests** read and write, **Issues** read and write (for [issue status](#issue-status)), **Actions** and **Deployments** read, **Metadata** read. Store it alone in a `0600` file outside the checkout.

Contents write can do more than open a draft, so publishing is refused unless `main` has active rulesets requiring a pull request and blocking force pushes and deletion, the token's identity can never bypass them, and the repository records no deployments. Classic branch protection is not accepted because its bypass list cannot be read this way. Creating the ruleset and token is a maintainer action; the pilot never does it.

Pushing a branch can also start a host build. Vercel reports these as commit statuses, not GitHub deployments, so the deployments check cannot see them. `vercel.json` therefore sets `git.deploymentEnabled` to `false` for `factory/**`, and `publish` refuses unless the commit being pushed carries that rule and no `true` rule. Vercel reads the file from the pushed commit, so a run whose base predates the rule cannot be published; start a new one. This covers Vercel only: check any other integration that builds on push before installing it. The branch of pictures carries the same file and gets the same check. After the first publish following a change here, confirm that `gh api repos/zaknafeyn-org/smart-wardrobe/commits/<head>/status` lists no Vercel build.

### Commands

```sh
# Use the project Node 22.18 binary: the check sandbox and corepack come from it.
pilot() { "$HOME/.local/share/mise/installs/node/22.18.0/bin/node" --env-file="$HOME/.config/smart-wardrobe-factory/pilot.env" scripts/factory/pilot/cli.mjs "$@"; }
pilot preflight
pilot start issue:12 --path docs/TESTING.md
# Manual work: record it with `node scripts/factory/cli.mjs submit direct '...'`, then:
pilot start local:<id> --path packages/domain/src --implementer anthropic
pilot status
pilot status <run>
pilot publish <run> --confirm <full head SHA from status>
pilot verify <run>
```

`--path` declares what the change may touch and is required for manual runs. The base is a freshly fetched `origin/main`. The policy allows only tightly scoped documentation, tests and small source changes outside sensitive areas (10 files, 300 lines). Requests involving access, privacy, quotas, dependencies, releases or infrastructure still go to a maintainer. The fixed compatibility heading on the change-request form is ignored for intake, but the reporter’s answers are checked.

### Run states and recovery

| Status             | Meaning                                       | Next                                                    |
| ------------------ | --------------------------------------------- | ------------------------------------------------------- |
| `active`           | the worker is running                         | wait, or `cancel` (takes effect at the next checkpoint) |
| `interrupted`      | the worker died                               | `recover` or `cancel`                                   |
| `failed`           | runner, provider or source error              | fix the cause, then `recover` or `cancel`               |
| `blocked`          | review blockers or failing checks             | read `status`; `cancel` before starting the scope again |
| `waiting-answer`   | a question is on the issue                    | answer there; manual runs then need `recover`           |
| `needs-maintainer` | outside pilot policy, or a decision is needed | a maintainer handles it                                 |
| `ready`            | reviewed and checked locally, not published   | `publish`                                               |
| `published`        | draft exists, **not** verified by itself      | `verify`                                                |

`recover` rechecks authorization, restarts implementation from the base if no commit was saved, and otherwise reuses the saved commit. A second `publish` reuses the existing branch and draft and never overwrites an unexpected commit.

`verify` reports `verified` only when the draft's current head has the independent review, the local checks and a successful `.github/workflows/ci.yml` pull request run. Anything missing, stale or failing reports `incomplete` with reasons. A new commit on the draft invalidates earlier evidence. Run state and checkouts live under `<state>/pilot/runs/<run>`.

To roll back, stop using the commands, revoke the publisher token and delete the pilot profile logins. The first pilot command upgrades the state database to version 2 (added tables only); polling works with both versions, but older factory code does not read version 2.

### Tests

```sh
FACTORY_PI_NODE=... FACTORY_PI_ENTRY=... node --test scripts/factory/*.test.mjs scripts/factory/pilot/*.test.mjs
```

With the two Pi variables set, the suite also runs the real Pi CLI in the sandbox with a scripted provider (no model calls).

## Scheduled dispatch

Every ten minutes, when enabled, dispatch takes the **oldest approved issue that was never attempted**, runs the pilot on it and publishes a draft. Adding `factory:ready` is your authority to publish: agent output becomes public before you have read it. You decide on the draft; merging it deploys to production ([ADR 0013](adr/0013-automatic-deployment-on-merge.md)). Local submissions are never dispatched.

### What an issue needs

**Files the change may touch** is optional for scheduled issues. To set the edit scope yourself, give one repository path per line (for example `docs/TESTING.md`). Otherwise leave the field blank; do not enter instructions such as “find the files.” Malformed paths and issues refused by the text policy are skipped without a model call and listed in `dispatch-status`.

For an approved issue with no paths, one read-only model pass inspects the pinned base and proposes exact files, including any needed tests. The coordinator validates and freezes the list before implementation. `pilot status <run>` shows the approved edit scope and whether it was inferred. The implementer cannot expand it. `factory:ready` approves discovery and draft publication under the same low-risk policy, not unrestricted editing. Manual `pilot start` still requires `--path`. For issue runs whose resolved scope includes code or tests, a planner on the implementer’s provider first decides whether behavior changes. For a behavior change it prepares `openspec/changes/factory-issue-<number>` before coding. It can write only there. The coordinator strictly validates and freezes the proposal, design, delta and tasks; other OpenSpec files and removed requirements are off-limits. The plan has a separate cap of 8 files, 300 lines and 24,000 bytes. Local submissions still need an existing accepted OpenSpec change for behavior changes.

The independent reviewer checks the specification against the approved issue and the code and tests against the specification. The coordinator formats the changed code and documentation with the repository’s pinned formatter; the OpenSpec files remain frozen. If local acceptance fails, the same provider gets one repair round within the same scope, followed by new independent review and acceptance on the repaired commit. Install failures and CI failures are not repaired by the Factory. Review the specification and draft before deciding whether to merge.

Each approved revision is attempted once, including discovery, which counts toward the daily run limit. If a detail is missing, the factory can [ask on the issue](#questions). If discovery cannot establish a safe scope or does not finish, edit the issue (optionally with explicit paths) and add `factory:ready` again. Recovery after a scope was saved reuses it.

### Limits and pause

| Setting in `pilot.env`          | Default | Effect                                          |
| ------------------------------- | ------- | ----------------------------------------------- |
| `FACTORY_DISPATCH_MAX_PER_DAY`  | 12      | scheduled runs in any 24 hours                  |
| `FACTORY_DISPATCH_MAX_DRAFTS`   | 3       | open factory drafts, including manual ones      |
| `FACTORY_DISPATCH_MAX_FAILURES` | 2       | consecutive failed runs before it pauses itself |

It also pauses after any authentication failure. If explicit paths overlap an open draft, dispatch skips the issue for now. If discovery finds an overlap, the run waits with its file list saved and the worker slot free, so other issues can proceed. It rechecks approval and overlap before continuing. While a run is active or interrupted, dispatch starts nothing else and never recovers it for you.

`pilot pause` stops new runs and publication. If discovery is in progress, it saves the file list and waits before implementation. If implementation already started, the run finishes its checks, stays `ready` and is published after `pilot resume`. A publication refused for another reason (ruleset, host build, GitHub error) is not retried; fix the cause and use `pilot publish`.

After you merge one draft, the others are behind `main` and the ruleset asks you to update them. The new head is not covered by the factory's review, so `verify` reports `incomplete`; read what the update brought in before merging.

### Install

Dispatch runs from its own checkout, so it never executes your unfinished work. This guards against accidents, not against malicious code.

```sh
CHECKOUT="$HOME/.local/share/smart-wardrobe-factory/checkout"
git clone https://github.com/zaknafeyn-org/smart-wardrobe.git "$CHECKOUT"
cat >> "$HOME/.config/smart-wardrobe-factory/pilot.env" <<EOF
FACTORY_NODE=$HOME/.local/share/mise/installs/node/22.18.0/bin/node
FACTORY_DISPATCH_CHECKOUT=$CHECKOUT
EOF
cp "$CHECKOUT"/scripts/factory/systemd/smart-wardrobe-factory-dispatch.{service,timer} "$HOME/.config/systemd/user/"
systemctl --user daemon-reload
pilot pause 'first start'
systemctl --user start smart-wardrobe-factory-dispatch.service
journalctl --user -u smart-wardrobe-factory-dispatch.service -n 20 --no-pager   # expect "outcome": "paused"
pilot resume
systemctl --user start smart-wardrobe-factory-dispatch.service                  # one real wake
pilot dispatch-status
systemctl --user enable --now smart-wardrobe-factory-dispatch.timer             # only after that looks right
```

The first wake while paused checks only that the service starts; the trust check, credentials and sandbox are exercised by the first real wake. A real wake with an eligible issue spends model usage and publishes without asking.

### Operate

```sh
pilot dispatch-status      # paused, limits, last outcome and why issues were skipped
pilot status               # runs; scheduled ones are marked
pilot pause 'reason'
pilot resume
git -C "$CHECKOUT" pull --ff-only   # update the code dispatch runs; copy units again if they changed
systemctl --user disable --now smart-wardrobe-factory-dispatch.timer   # turn it off
```

`pilot` here can run from either checkout; both use the same state directory. The base of each run is always the current `main`, even before you update the dispatch checkout.

## Pictures in the draft

When a run changes interface code (`apps/web/src` or `packages/*/src`, not only tests), the factory renders 16 known screens at a desktop and a phone size, before and after the change. The draft description gets a collapsed **Screenshots** section with up to six pictures that look different, each with its screen name, address and width. Use that name when you ask a person or an agent for a correction.

- The screens and their synthetic data are fixed in `scripts/factory/pilot/scenes.mjs`. Issues and models cannot change them. Add a screen there when the app gets one, and update the answers when the app asks its service for something new.
- A change that needs other steps, data, languages or browsers does not show. The description says how many pictures were compared, and names screens that rendered before the change but not after it.
- Pictures are not a check. If they cannot be made or uploaded, the draft says so and is published anyway. They show the reviewed commit, not later ones.
- They are kept on `factory/<run>-screens`, never in the change. Deleting that branch breaks the pictures in that draft, so delete it only when you no longer need them.

The host needs the Chromium of the pinned Playwright. Install it once, and again after a Playwright update, from an installed checkout: `pnpm --filter @smart-wardrobe/web exec playwright install chromium`. `preflight` warns when no browser is installed, but does not check its version. `PLAYWRIGHT_BROWSERS_PATH` in `pilot.env` overrides the default location.

## Issue status

An approved issue shows what the factory is doing: **one `factory:…` status label and one comment**, edited in place, which also names the current step. Questions are separate comments. Manual `pilot start`, `recover`, `publish` and `cancel` on an issue report too.

| Label                      | Meaning                                                                     |
| -------------------------- | --------------------------------------------------------------------------- |
| `factory:skipped`          | not picked up; the comment says why and what to change                      |
| `factory:in-progress`      | a run is working or waiting for an overlap or pause to clear                |
| `factory:needs-answer`     | a question is waiting for you in the comments; no code is written yet       |
| `factory:draft-ready`      | the draft is linked in the comment; CI still decides whether it is verified |
| `factory:needs-maintainer` | the run stopped, was interrupted, or publishing was refused                 |
| `factory:failed`           | a runner or provider error; recover after fixing it                         |

A draft closed without merging removes the label and says so. Merging closes the issue through `Closes #n` and removes the label. Limits and a pause before any run are not written to waiting issues; see `pilot dispatch-status`. Apart from question text, comments use fixed wording and never include model output, run errors or host paths.

**You are not notified** when the publisher token is your own account: GitHub does not notify you of your own comments or pull requests. Look at the issue list, or filter by label. Use a separate bot account if you want to be notified about questions.

### Questions

While choosing files or writing the specification, the factory can ask one to three questions, at most twice per run. It posts them as a new comment, sets `factory:needs-answer` and lets other issues proceed.

- **Reply in one new comment** from a login in `FACTORY_MAINTAINERS`. Your next comment is taken as the answer, whatever it says. Other people's replies, and comments edited by someone else, are ignored.
- The next wake that is not held back by another run or the open-draft limit resumes the same run from the current `main`. This does not count as another run in the daily limit, but it uses the models again. For a run you started with `pilot start`, use `pilot recover <run>` after answering.
- Answers go through the same word filter as the issue. A refused answer stops the run as `factory:needs-maintainer`.
- Do not edit or delete an answer once work has resumed: the run stops and nothing is published. Later comments change nothing.
- To start over instead, edit the issue and add `factory:ready` again. Removing `factory:ready` or closing the issue cancels the waiting run.

It cannot ask once coding has started, or for documentation-only issues that declare their paths.

### Set up

1. Add **Issues: read and write** to the publisher token (GitHub → Developer settings → Fine-grained tokens → the publisher token).
2. Create the labels once:

```sh
for l in in-progress:1d76db needs-answer:d876e3 draft-ready:0e8a16 skipped:cfd3d7 needs-maintainer:fbca04 failed:d73a4a; do
  gh label create "factory:${l%%:*}" --color "${l##*:}" --description 'Set by the factory'
done
```

3. Update the dispatch checkout, then run `pilot preflight`: `warnings` must be empty. The write permission is tested only while the repository has an open issue.

Status problems never block or change a run. They appear as `warnings` in `preflight` and `statusErrors` in `dispatch-status`.

Issues write is wider than the factory uses: the token could edit issues or add `factory:ready`, and if it belongs to a maintainer that would count as approval. The broker refuses every such call and agents never see the token, but treat the token file as able to approve work. A separate bot account that is not in `FACTORY_MAINTAINERS` removes this risk.
