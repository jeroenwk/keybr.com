"use strict";

// A small modal window with a progress bar, shown while syncing.

const { BrowserWindow } = require("electron");

const PAGE = `<!DOCTYPE html>
<html><head><meta charset="utf-8"><style>
  html, body { margin: 0; height: 100%; }
  body {
    font: 14px system-ui, sans-serif; color: #ddd; background: #333;
    display: flex; flex-direction: column; justify-content: center;
    padding: 0 24px; box-sizing: border-box; gap: 12px; user-select: none;
  }
  h1 { font-size: 16px; font-weight: 600; margin: 0; }
  #text { min-height: 1.4em; }
  .bar { height: 8px; background: #555; border-radius: 4px; overflow: hidden; }
  #fill { height: 100%; width: 0%; background: #7cb342; transition: width .2s; }
  body.error #fill { background: #e57373; }
</style></head><body>
  <h1 id="title"></h1>
  <div class="bar"><div id="fill"></div></div>
  <div id="text"></div>
<script>
  function update(s) {
    document.getElementById("title").textContent = s.title;
    document.getElementById("text").textContent = s.text;
    document.getElementById("fill").style.width = Math.round(s.fraction * 100) + "%";
    document.body.classList.toggle("error", !!s.error);
  }
</script>
</body></html>`;

/**
 * Opens the progress window. Returns an object with `update(fraction, text)`,
 * `error(text)` and `close()`.
 */
async function openProgress(parent, title) {
  const win = new BrowserWindow({
    parent,
    modal: parent != null,
    width: 440,
    height: 150,
    resizable: false,
    minimizable: false,
    maximizable: false,
    fullscreenable: false,
    closable: false,
    frame: false,
    show: false,
    backgroundColor: "#333333",
    webPreferences: { contextIsolation: true, sandbox: true, javascript: true },
  });
  await win.loadURL("data:text/html;charset=utf-8," + encodeURIComponent(PAGE));
  let state = {
    title,
    text: "Connecting to keybr.com…",
    fraction: 0.02,
    error: false,
  };
  const render = () => {
    if (!win.isDestroyed()) {
      win.webContents
        .executeJavaScript(`update(${JSON.stringify(state)})`)
        .catch(() => {});
    }
  };
  render();
  win.show();
  return {
    update(fraction, text) {
      state = { ...state, fraction, text };
      render();
    },
    error(text) {
      state = { ...state, text, error: true };
      render();
    },
    close() {
      if (!win.isDestroyed()) {
        win.setClosable(true);
        win.destroy();
      }
    },
  };
}

module.exports = { openProgress };
