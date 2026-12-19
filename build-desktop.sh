#!/usr/bin/env bash
# Build the offline, ad-free keybr desktop app for this computer's OS.
# Output goes to desktop/dist/.
set -euo pipefail
export NVM_DIR="$HOME/.nvm"; . "$NVM_DIR/nvm.sh"; nvm use 26 >/dev/null
cd "$(dirname "$0")"
npm install
npm run compile
npm run build -- --no-stats
cd desktop
npm install
npx electron-builder --publish never
