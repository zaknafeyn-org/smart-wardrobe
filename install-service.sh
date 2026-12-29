#!/usr/bin/bash
#
# Software factory setup (based on the Pi agent), step 1 of 3: install.
#
# This script is used to configure the Smart Wardrobe software factory, which is
# built on the Pi coding agent. It creates the private config and state folders,
# installs the systemd user service and timer, and opens service.env for editing.
# It does not enable the timer. Run it from the repository root.
#
# Next: manual-factory-poll.sh. Runbook: docs/FACTORY.md

install -d -m 700 "$HOME/.config/smart-wardrobe-factory" \
    "$HOME/.local/state/smart-wardrobe-factory"
  mkdir -p "$HOME/.config/systemd/user"

  cp scripts/factory/systemd/smart-wardrobe-factory.{service,timer} \
    "$HOME/.config/systemd/user/"

  config="$HOME/.config/smart-wardrobe-factory/service.env"
  if [ ! -e "$config" ]; then
    install -m 600 /dev/null "$config"
  fi
  chmod 600 "$config"
  nano "$config"
