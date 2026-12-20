#!/usr/bin/env bash
# Runs keybr as a background server on this Mac, without a window, for use from
# web browsers on other computers. It starts when you log in, and restarts by
# itself if it stops.
#
#   ./install-server-macos.sh            install, or update after code changes
#   ./install-server-macos.sh uninstall  stop and remove it (keeps the lessons)
#
# Environment: KEYBR_PORT (47821), KEYBR_URL (the address people open).
set -euo pipefail
cd "$(dirname "$0")"

LABEL=com.keybr.server
PORT="${KEYBR_PORT:-47821}"
URL="${KEYBR_URL:-http://jeroenwk.zapto.org:$PORT/}"
HOME_DIR="$HOME/Library/Application Support/keybr-server"
PLIST="$HOME/Library/LaunchAgents/$LABEL.plist"
DOMAIN="gui/$(id -u)"

stop() {
  launchctl bootout "$DOMAIN/$LABEL" 2>/dev/null || true
  for _ in $(seq 50); do
    launchctl print "$DOMAIN/$LABEL" >/dev/null 2>&1 || return 0
    sleep 0.2
  done
}

if [ "${1:-}" = uninstall ]; then
  stop
  rm -f "$PLIST"
  rm -rf "$HOME_DIR/app"
  echo "Removed. The lessons are still in $HOME_DIR/data"
  exit 0
fi

export NVM_DIR="$HOME/.nvm"
. "$NVM_DIR/nvm.sh"
nvm use 26 >/dev/null
npm install
npm run compile
npm run build -- --no-stats

stop
# Another program can have the same port on the loopback address only. That is
# not a problem, because people connect to the network address.
if lsof -nP -iTCP:"$PORT" -sTCP:LISTEN | grep -v "127.0.0.1:\|\[::1\]:" |
  grep -q LISTEN; then
  echo "Port $PORT is in use. Is the keybr desktop app open? Quit it first." >&2
  exit 1
fi

# A copy, so that working on the source code does not affect the server.
mkdir -p "$HOME_DIR/data" "$HOME/Library/LaunchAgents"
chmod 700 "$HOME_DIR"
rm -rf "$HOME_DIR/app"
mkdir "$HOME_DIR/app"
cp -R root "$HOME_DIR/app/root"
cp "$(nvm which 26)" "$HOME_DIR/app/node"

rm -f "$PLIST"
plutil -create xml1 "$PLIST"
set_value() { plutil -insert "$1" "-$2" "$3" "$PLIST"; }
set_value Label string "$LABEL"
set_value ProgramArguments json '[]'
set_value ProgramArguments.0 string "$HOME_DIR/app/node"
set_value ProgramArguments.1 string "$HOME_DIR/app/root/index.js"
set_value WorkingDirectory string "$HOME_DIR/data"
set_value RunAtLoad bool true
set_value KeepAlive bool true
set_value ProcessType string Interactive
set_value StandardOutPath string "$HOME_DIR/server.log"
set_value StandardErrorPath string "$HOME_DIR/server.log"
set_value EnvironmentVariables json '{}'
set_env() { set_value "EnvironmentVariables.$1" string "$2"; }
set_env NODE_ENV production
set_env KEYBR_SERVER 1
set_env APP_URL "$URL"
set_env COOKIE_DOMAIN ""
set_env COOKIE_SECURE false
set_env DATA_DIR "$HOME_DIR/data"
set_env DATABASE_CLIENT sqlite
set_env DATABASE_FILENAME "$HOME_DIR/data/database.sqlite"
set_env SERVER_PORT "$PORT"
set_env MAIL_DOMAIN localhost
set_env MAIL_KEY ""
set_env MAIL_FROM_ADDRESS user@localhost
set_env MAIL_FROM_NAME keybr

launchctl bootstrap "$DOMAIN" "$PLIST"
ADDRESS="$(ipconfig getifaddr "$(route -n get default |
  awk '/interface:/ { print $2 }')" || echo localhost)"
for _ in $(seq 60); do
  if curl -sf -o /dev/null "http://$ADDRESS:$PORT/account"; then
    echo "keybr is running: $URL"
    exit 0
  fi
  sleep 0.5
done
echo "keybr did not start, see $HOME_DIR/server.log" >&2
exit 1
