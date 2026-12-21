# keybr desktop (offline, ad-free)

The keybr typing tutor packaged as a desktop app for Linux, Windows and macOS.

- Runs the keybr server inside the app; no browser needed.
- Works without an internet connection: every request that is not to the
  built-in local server is blocked. No ads, analytics or trackers.
- Your progress is stored on your computer, in the app's data folder:
  - Linux: `~/.config/keybr`
  - Windows: `%APPDATA%\keybr`
  - macOS: `~/Library/Application Support/keybr`

## keybr.com account

On the Account page, you can sign in with the keybr.com account you use online.
Each keybr.com account then has its own profile in the app, with its lessons
and settings, which is synced with keybr.com (when the app starts, before it
closes, and when you ask for it). Signing in with another account shows that
account's profile. Signing out of keybr.com only stops the syncing: the app
keeps the profile it shows, and its lessons are synced when that account signs
in again.

## Install

| OS      | File                         | How                                                                 |
|---------|------------------------------|---------------------------------------------------------------------|
| Windows | `keybr Setup 1.0.0.exe`      | Double-click. If SmartScreen warns: "More info" → "Run anyway".     |
| macOS   | `keybr-1.0.0-arm64.dmg` (Apple Silicon) / `keybr-1.0.0.dmg` (Intel) | Open, drag keybr to Applications. First launch: right-click → Open, or System Settings → Privacy & Security → "Open Anyway". |
| Ubuntu/Debian | `keybr-desktop_1.0.0_amd64.deb` | `sudo apt install ./keybr-desktop_1.0.0_amd64.deb`               |
| Other Linux | `keybr-1.0.0.AppImage`  | `chmod +x` and run (needs `libfuse2`).                              |

The installers are not code-signed, hence the one-time warnings on Windows and macOS.

## Build

- This OS: `./build-desktop.sh` in the repository root (output in `desktop/dist/`).
- All OSes: run the **Desktop app** workflow in GitHub Actions, or push a tag
  `desktop-v1.0.0` to publish the installers as a GitHub Release.
- Run without packaging (after building `root/`): `cd desktop && npm start`.
