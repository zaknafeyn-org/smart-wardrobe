#!/usr/bin/bash
#
# Software factory setup (based on the Pi agent), step 2 of 3: preflight check.
#
# This script is used to configure the Smart Wardrobe software factory, which is
# built on the Pi coding agent. It runs `doctor` with the service environment to
# check that Pi launches and GitHub issues are readable. Despite its name, it does
# not poll. Run it from the repository root.
#
# Next: configure-factory-polling.sh. Runbook: docs/FACTORY.md
set -euo pipefail

config="$HOME/.config/smart-wardrobe-factory/service.env"
project_node="$HOME/.local/share/mise/installs/node/22.18.0/bin/node"
factory_cli="$PWD/scripts/factory/cli.mjs"

systemctl --user daemon-reload

systemd-run --user --wait --pipe --collect \
  -p "EnvironmentFile=$config" \
  "$project_node" "$factory_cli" doctor
