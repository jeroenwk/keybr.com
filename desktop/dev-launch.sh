#!/usr/bin/env bash
# Start the keybr desktop app straight from the source tree (latest build of
# ../root), without packaging an installer. Used by the "keybr (dev)" launcher.
cd "$(dirname "$0")"
exec ./node_modules/electron/dist/electron . --no-sandbox "$@" >"$HOME/.cache/keybr-dev.log" 2>&1
