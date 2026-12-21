/**
 * Runs the test with the server in the desktop app, or outside of it.
 * Restore the setting afterwards: `ctx.after(withDesktopMode(true))`.
 */
export function withDesktopMode(enabled: boolean): () => void {
  const saved = process.env.KEYBR_DESKTOP;
  if (enabled) {
    process.env.KEYBR_DESKTOP = "1";
  } else {
    delete process.env.KEYBR_DESKTOP;
  }
  return () => {
    if (saved === undefined) {
      delete process.env.KEYBR_DESKTOP;
    } else {
      process.env.KEYBR_DESKTOP = saved;
    }
  };
}
