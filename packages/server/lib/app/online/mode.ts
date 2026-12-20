/**
 * Server mode: keybr runs in the background, without the desktop app, and is
 * used from web browsers on other computers. Everyone signs in with their own
 * keybr.com account, and nothing else is accessible without signing in.
 */
export function isServerMode(): boolean {
  return process.env.KEYBR_SERVER === "1";
}
