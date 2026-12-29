#!/usr/bin/bash
#
# Software factory setup (based on the Pi agent), step 3 of 3: scheduled polling.
#
# This script is used to configure the Smart Wardrobe software factory, which is
# built on the Pi coding agent. It checks the setup, runs one poll through the
# real systemd service, then enables the ten-minute timer. The factory is a
# dry run: it only reads GitHub issues and does not start any agent work.
#
# Run first: install-service.sh (step 1), manual-factory-poll.sh (step 2).
#
# Usage:
#   ./configure-factory-polling.sh            check, poll once, enable the timer
#   ./configure-factory-polling.sh --verify   wait for two scheduled polls (up to ~21 min)
#   ./configure-factory-polling.sh --status   show the timer and the factory state
#   ./configure-factory-polling.sh --disable  turn the timer off
#
# Runbook: docs/FACTORY.md
set -euo pipefail

unit="smart-wardrobe-factory"
config="$HOME/.config/smart-wardrobe-factory/service.env"
export NODE_NO_WARNINGS=1

fail() {
  echo "ERROR: $*" >&2
  exit 1
}

# Read one plain KEY=value setting without executing the env file.
setting() {
  local value
  value="$(sed -n "s/^$1=//p" "$config" | tail -n 1)"
  [[ -n "$value" ]] || fail "$1 is not set in $config"
  printf '%s' "$value"
}

factory_status() {
  FACTORY_STATE_DIR="$factory_state" "$project_node" "$factory_cli" status
}

# Print one field of the last poll: started, finished or outcome.
poll_field() {
  factory_status | "$project_node" -e '
    const { poll } = JSON.parse(require("node:fs").readFileSync(0, "utf8"))
    console.log(poll?.[process.argv[1]] ?? 0)' "$1"
}

require_ok() {
  local outcome
  outcome="$(poll_field outcome)"
  [[ "$outcome" == ok ]] ||
    fail "Last poll outcome is '$outcome'. See: journalctl --user -u $unit.service"
}

# Wait for a poll that started after $1 and has finished; print its start time.
wait_for_poll() {
  local previous="$1" deadline=$((SECONDS + 660)) started finished
  while ((SECONDS < deadline)); do
    started="$(poll_field started)"
    finished="$(poll_field finished)"
    if ((started > previous && finished >= started)); then
      echo "$started"
      return
    fi
    sleep 5
  done
  fail "No scheduled poll finished within 11 minutes."
}

enable_polling() {
  systemctl --user daemon-reload
  echo "== Preflight"
  systemd-run --user --wait --pipe --collect --quiet \
    -p "EnvironmentFile=$config" "$project_node" "$factory_cli" doctor
  echo "== One poll through the service"
  systemctl --user start "$unit.service"
  require_ok
  factory_status
  echo "== Enable the timer"
  systemctl --user enable --now "$unit.timer"
  systemctl --user list-timers "$unit.timer" --no-pager
}

verify_polling() {
  systemctl --user is-active --quiet "$unit.timer" || fail "The timer is not active."
  local since first second gap
  since="$(date '+%Y-%m-%d %H:%M:%S')"
  echo "Waiting for two scheduled polls. Do not start manual polls meanwhile."
  first="$(wait_for_poll "$(poll_field started)")"
  require_ok
  echo "First poll:  $(date -d "@$((first / 1000))" '+%F %T %Z')"
  second="$(wait_for_poll "$first")"
  require_ok
  echo "Second poll: $(date -d "@$((second / 1000))" '+%F %T %Z')"
  gap=$(((second - first) / 1000))
  ((gap >= 570 && gap <= 630)) || fail "Polls were ${gap}s apart, expected about 600s."
  journalctl --user -u "$unit.service" --since "$since" --no-pager
  factory_status
  echo "PASS: two successful scheduled polls, ${gap}s apart."
}

action="${1:-enable}"
case "$action" in
  --disable)
    systemctl --user disable --now "$unit.timer"
    exit
    ;;
  enable | --verify | --status) ;;
  *) fail "Unknown option '$action'. Use --verify, --status or --disable." ;;
esac

[[ -f "$config" ]] || fail "$config is missing. Run ./install-service.sh first."
for type in service timer; do
  [[ -f "$HOME/.config/systemd/user/$unit.$type" ]] ||
    fail "$unit.$type is not installed. Run ./install-service.sh first."
done
project_node="$(setting FACTORY_NODE)"
factory_cli="$(setting FACTORY_CLI)"
factory_state="$(setting FACTORY_STATE_DIR)"

case "$action" in
  enable) enable_polling ;;
  --verify) verify_polling ;;
  --status)
    systemctl --user list-timers "$unit.timer" --no-pager
    factory_status
    ;;
esac
