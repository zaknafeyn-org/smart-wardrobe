# Factory runbook

The first part covers the read-only dry run. The [draft PR pilot](#draft-pr-pilot) is separate and operator-started.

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

One maintainer-selected work item at a time: implement, independent review by the other provider, checks on a fresh checkout, then a draft PR after a separate confirmation. Nothing schedules it, `tick` never starts it, and it cannot merge, mark a PR ready, deploy or change repository settings.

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

`publish` and `verify` need a second fine-grained token, preferably from a dedicated bot account, limited to this repository: **Contents** and **Pull requests** read and write, **Actions** and **Deployments** read, **Metadata** read. Store it alone in a `0600` file outside the checkout.

Contents write can do more than open a draft, so publishing is refused unless `main` has active rulesets requiring a pull request and blocking force pushes and deletion, the token's identity can never bypass them, and the repository records no deployments. Classic branch protection is not accepted because its bypass list cannot be read this way. Creating the ruleset and token is a maintainer action; the pilot never does it.

Pushing a branch can also start a host build. Vercel reports these as commit statuses, not GitHub deployments, so the deployments check cannot see them. `vercel.json` therefore sets `git.deploymentEnabled` to `false` for `factory/**`, and `publish` refuses unless the commit being pushed carries that rule and no `true` rule. Vercel reads the file from the pushed commit, so a run whose base predates the rule cannot be published; start a new one. This covers Vercel only: check any other integration that builds on push before installing it. After the first publish following a change here, confirm that `gh api repos/zaknafeyn-org/smart-wardrobe/commits/<head>/status` lists no Vercel build.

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

`--path` declares what the change may touch and is required. The base is a freshly fetched `origin/main`. The policy fails closed: only documentation, tests and small source fixes outside sensitive areas (10 files, 300 lines) pass, and a request that mentions topics such as sign-in, permissions, data, dependencies or releases goes to a maintainer. The word check is deliberately broad: the change-request and infrastructure forms always trip it, and most OpenSpec changes will too.

### Run states and recovery

| Status             | Meaning                                       | Next                                                    |
| ------------------ | --------------------------------------------- | ------------------------------------------------------- |
| `active`           | the worker is running                         | wait, or `cancel` (takes effect at the next checkpoint) |
| `interrupted`      | the worker died                               | `recover` or `cancel`                                   |
| `failed`           | runner, provider or source error              | fix the cause, then `recover` or `cancel`               |
| `blocked`          | review blockers or failing checks             | read `status`; `cancel` before starting the scope again |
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
