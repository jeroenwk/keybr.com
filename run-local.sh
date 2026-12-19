#!/usr/bin/env bash
# Start the ad-free local keybr at http://localhost:3000
export NVM_DIR="$HOME/.nvm"; . "$NVM_DIR/nvm.sh"; nvm use 26 >/dev/null
cd "$(dirname "$0")"
NODE_ENV=production exec node --enable-source-maps ./root/index.js
