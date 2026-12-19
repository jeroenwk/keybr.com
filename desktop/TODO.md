# Desktop app: what is left to do

Status as of 2026-12-19, branch `local-no-ads`.

## 1. Test server mode (Share on Local Network) from another computer

Built and committed in `3be3efdf`, but not tested over the network: the work
Mac's VPN/firewall blocks connections to its own network address.

On a Mac without that protection:

```shell
git pull
nvm install 26 && nvm use 26
npm install && npm run compile && npm run build -- --no-stats
cd desktop && npm ci
node node_modules/electron/install.js   # only if Electron says its binary is missing
npm start
```

Then:

- [ ] Share → "Share on Local Network". Click Allow in the macOS firewall prompt.
- [ ] Share → "Show Network Address…" shows `http://<ip>:47821/`.
- [ ] Open that address on another computer or phone on the same network: the page loads.
- [ ] Type a lesson there. It shows up in the app's profile page on the Mac (same account).
- [ ] The account page on the other computer says "shared from another computer"
      and has no keybr.com buttons.
- [ ] From the other computer, `curl -X POST http://<ip>:47821/_/desktop/sync` returns 403.
- [ ] Multiplayer works from the other computer (not checked at all yet).
- [ ] Turn sharing off: the other computer can no longer connect, and the app
      keeps working (the server restarts without an error dialog).
- [ ] Quit and restart the app: the sharing setting is remembered.

Possible improvements after testing:

- Show in the window (title or a small banner) that keybr is shared.
- Stop sharing automatically when the app quits? (Today it stays on for the next launch.)

## 2. Mac installer: signing and notarization

Unsigned .dmg builds work (right-click → Open on first launch). To remove
the warning:

- [ ] Check that the Apple account is in the paid Developer Program.
- [ ] Xcode → Settings → Accounts → Manage Certificates → + → "Developer ID Application".
      (The work Mac only has an "Apple Development" certificate: not enough.)
- [ ] Create an app-specific password at appleid.apple.com; note the Team ID.
- [ ] Configure electron-builder: `mac.identity`, `hardenedRuntime: true`,
      `notarize` (env `APPLE_ID`, `APPLE_APP_SPECIFIC_PASSWORD`, `APPLE_TEAM_ID`),
      and the same as GitHub secrets for the workflow.

Local packaging note: `build-desktop.sh` runs electron-builder inside the
monorepo. Do as the CI workflow does instead: copy `desktop/` (without
`node_modules`/`dist`) and `root/` to a temporary folder, then run
`npm ci && npx electron-builder --mac` there.

## 3. Windows installer (on hold)

- [ ] Run the "Desktop app" GitHub Actions workflow to build the .exe
      (includes the loopback-only server, so no firewall prompt unless sharing).
- [ ] Test installing without admin rights (per-user install, `perMachine: false`).
- [ ] Maybe add a `portable` target as a fallback for PCs that block installers.
- [ ] Note: turning on sharing on Windows triggers the firewall prompt, which needs admin.
- [ ] Optional: code signing (e.g. Azure Trusted Signing) to remove the SmartScreen warning.

## Done today

- Loopback-only server by default (`SERVER_HOST`), no admin firewall prompt.
- No "exec" Dock icons on macOS (server runs through the helper executable).
- Server mode (above), not yet tested over the network.
