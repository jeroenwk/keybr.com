#!/usr/bin/env bash
# Rebuild the app code (server + web bundle) after source changes.
# Afterwards, (re)start the "keybr (dev)" launcher to test.
set -euo pipefail
export NVM_DIR="$HOME/.nvm"; . "$NVM_DIR/nvm.sh"; nvm use 26 >/dev/null
cd "$(dirname "$0")/.."
npm run compile >/dev/null
npm run build -- --no-stats
