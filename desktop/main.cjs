"use strict";

// keybr desktop: runs the ad-free keybr server locally and shows it in a window.
// Works fully offline: every request from the app window that does not go to
// the local server is blocked. The optional keybr.com account link (online.cjs)
// uses its own separate session.

const {
  app,
  BrowserWindow,
  Menu,
  dialog,
  ipcMain,
  shell,
  session,
} = require("electron");
const { spawn } = require("node:child_process");
const fs = require("node:fs");
const http = require("node:http");
const path = require("node:path");
const online = require("./online.cjs");
const { openProgress } = require("./progress.cjs");

// Fixed ports, so that the page origin (and therefore locally stored
// settings and typing history) stays the same between launches.
const PORT = Number(process.env.KEYBR_PORT) || 47821; // Overridable for tests.
const PORT_WS = PORT + 1;
const ORIGIN = `http://localhost:${PORT}`;

let server = null;
let mainWindow = null;
let quitting = false;
let serverReady = false;
let syncing = false;
let closeSyncDone = false;

if (!app.requestSingleInstanceLock()) {
  app.quit();
} else {
  app.on("second-instance", () => {
    if (mainWindow) {
      if (mainWindow.isMinimized()) mainWindow.restore();
      mainWindow.focus();
    }
  });
  app.whenReady().then(main);
}

function serverRoot() {
  return app.isPackaged
    ? path.join(process.resourcesPath, "keybr")
    : path.join(__dirname, "..", "root");
}

// The executable that runs the server as plain Node. On macOS this is the
// bundle's helper app (e.g. "keybr Helper"), which macOS keeps out of the
// Dock; the main executable would give the server and each of its worker
// processes a Dock icon of their own.
function nodeExecutable() {
  if (process.platform === "darwin") {
    const name = path.basename(process.execPath);
    const helper = path.join(
      path.dirname(process.execPath),
      "..",
      "Frameworks",
      `${name} Helper.app`,
      "Contents",
      "MacOS",
      `${name} Helper`,
    );
    if (fs.existsSync(helper)) {
      return helper;
    }
  }
  return process.execPath;
}

function startServer() {
  const dataDir = path.join(app.getPath("userData"), "data");
  fs.mkdirSync(dataDir, { recursive: true });
  const log = fs.openSync(
    path.join(app.getPath("userData"), "server.log"),
    "w",
  );
  const env = {
    ...process.env,
    ELECTRON_RUN_AS_NODE: "1",
    NODE_ENV: "production",
    KEYBR_DESKTOP: "1",
    APP_URL: `${ORIGIN}/`,
    COOKIE_DOMAIN: "localhost",
    COOKIE_SECURE: "false",
    DATA_DIR: dataDir,
    DATABASE_CLIENT: "sqlite",
    DATABASE_FILENAME: path.join(dataDir, "database.sqlite"),
    // Loopback only: not reachable from the network, and Windows Firewall
    // does not ask for (admin) permission to allow it.
    SERVER_HOST: "127.0.0.1",
    SERVER_PORT: String(PORT),
    SERVER_PORT_WS: String(PORT_WS),
    MAIL_DOMAIN: "localhost",
    MAIL_KEY: "",
    MAIL_FROM_ADDRESS: "user@localhost",
    MAIL_FROM_NAME: "keybr",
  };
  server = spawn(nodeExecutable(), [path.join(serverRoot(), "index.js")], {
    cwd: dataDir, // keep the server from picking up a stray .env file
    env,
    stdio: ["ignore", log, log],
    windowsHide: true,
  });
  server.on("exit", (code) => {
    server = null;
    if (!quitting) {
      dialog.showErrorBox(
        "keybr",
        `The local keybr server stopped unexpectedly (code ${code}).\n` +
          `See ${path.join(app.getPath("userData"), "server.log")}`,
      );
      app.quit();
    }
  });
}

function stopServer() {
  if (server) {
    server.kill();
    server = null;
  }
}

function waitForServer(timeoutMs = 60000) {
  const started = Date.now();
  return new Promise((resolve, reject) => {
    const attempt = () => {
      const req = http.get(`${ORIGIN}/`, (res) => {
        res.resume();
        resolve();
      });
      req.on("error", () => {
        if (Date.now() - started > timeoutMs) {
          reject(new Error("The local keybr server did not start in time."));
        } else {
          setTimeout(attempt, 250);
        }
      });
    };
    attempt();
  });
}

function isLocal(url) {
  try {
    const u = new URL(url);
    if (
      u.protocol === "data:" ||
      u.protocol === "blob:" ||
      u.protocol === "devtools:"
    ) {
      return true;
    }
    return u.hostname === "localhost" || u.hostname === "127.0.0.1";
  } catch {
    return false;
  }
}

function blockNetwork() {
  // Offline and private: only the local server may be contacted.
  session.defaultSession.webRequest.onBeforeRequest((details, callback) => {
    callback({ cancel: !isLocal(details.url) });
  });
}

function createWindow() {
  mainWindow = new BrowserWindow({
    width: 1280,
    height: 860,
    minWidth: 800,
    minHeight: 600,
    title: "keybr",
    icon: path.join(__dirname, "resources", "icon.png"),
    autoHideMenuBar: true,
    backgroundColor: "#ffffff",
    webPreferences: {
      contextIsolation: true,
      nodeIntegration: false,
      sandbox: true,
      preload: path.join(__dirname, "preload.cjs"),
    },
  });
  mainWindow.loadURL(
    "data:text/html;charset=utf-8," +
      encodeURIComponent(
        `<html><body style="font-family:sans-serif;display:flex;` +
          `align-items:center;justify-content:center;height:100vh;margin:0;color:#555">` +
          `Starting keybr…</body></html>`,
      ),
  );
  // Links to other websites open in the normal browser, not in the app.
  mainWindow.webContents.setWindowOpenHandler(({ url }) => {
    if (!isLocal(url) && /^https?:/.test(url)) shell.openExternal(url);
    return { action: "deny" };
  });
  mainWindow.webContents.on("will-navigate", (event, url) => {
    if (!isLocal(url)) {
      event.preventDefault();
      if (/^https?:/.test(url)) shell.openExternal(url);
    }
  });
  mainWindow.on("closed", () => {
    mainWindow = null;
  });
}

function buildMenu() {
  const template = [
    ...(process.platform === "darwin" ? [{ role: "appMenu" }] : []),
    {
      label: "View",
      submenu: [
        {
          label: "Home",
          accelerator: "CmdOrCtrl+H",
          click: () => mainWindow?.loadURL(`${ORIGIN}/`),
        },
        { role: "reload" },
        { type: "separator" },
        { role: "resetZoom" },
        { role: "zoomIn" },
        { role: "zoomOut" },
        { type: "separator" },
        { role: "togglefullscreen" },
        { role: "toggleDevTools" },
      ],
    },
    { role: "editMenu" },
    { role: "windowMenu" },
  ];
  Menu.setApplicationMenu(Menu.buildFromTemplate(template));
}

function setupIpc() {
  // Only the local keybr page in the app window may use these.
  const handle = (channel, fn) => {
    ipcMain.handle(channel, (event, ...args) => {
      if (!String(event.senderFrame?.url ?? "").startsWith(`${ORIGIN}/`)) {
        throw new Error("Not allowed");
      }
      return fn(...args);
    });
  };
  handle("keybr:online-status", () => online.status());
  handle("keybr:sign-in", (url) => online.signIn(mainWindow, url));
  handle("keybr:sign-out", () => online.signOut());
  handle("keybr:sync", async () => {
    if (syncing) throw new Error("A sync is already running.");
    syncing = true;
    try {
      return await online.syncLessons(ORIGIN, mainWindow);
    } finally {
      syncing = false;
    }
  });
  handle("keybr:copy-settings", () => online.copySettings(ORIGIN));
}

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

function withTimeout(promise, ms, what) {
  return Promise.race([
    promise,
    sleep(ms).then(() => {
      throw new Error(`${what} took too long`);
    }),
  ]);
}

/**
 * Syncs lessons with keybr.com, with a progress window, if the app is signed
 * in to keybr.com and it can be reached. Does nothing otherwise (offline).
 * Uploads without asking: automatic sync is what the user chose.
 * Returns the sync report, or null if there was no sync.
 */
async function autoSync(when) {
  if (syncing || mainWindow == null || mainWindow.isDestroyed()) return null;
  syncing = true;
  let progress = null;
  try {
    const title =
      when === "close"
        ? "Syncing with keybr.com before closing"
        : "Syncing with keybr.com";
    if (when === "close") {
      // Show feedback right away; checking the connection may take a moment.
      progress = await openProgress(mainWindow, title);
      progress.update(0.05, "Checking the connection to keybr.com…");
    }
    const status = await online.status();
    if (status.state !== "signed-in") return null; // Offline or not linked.
    progress ??= await openProgress(mainWindow, title);
    const report = await withTimeout(
      online.syncLessons(ORIGIN, mainWindow, {
        confirm: async () => true,
        onProgress: (fraction, text) => progress.update(fraction, text),
      }),
      120000,
      "The sync",
    );
    await sleep(500); // Let "Done." be seen.
    return report;
  } catch (err) {
    progress?.error(
      `Sync failed: ${err.message || err}. Your lessons are safe in the ` +
        "app; they will be synced next time.",
    );
    await sleep(3000);
    return null;
  } finally {
    progress?.close();
    syncing = false;
  }
}

function setupAutoSync() {
  // At startup, once the app page is shown.
  mainWindow.webContents.once("did-finish-load", () => {
    autoSync("startup").then((report) => {
      if (process.env.KEYBR_SMOKE_TEST === "1") {
        // Test hook: report, then close the window (which syncs again).
        console.log("SMOKE startup-sync", JSON.stringify(report));
        setTimeout(() => mainWindow?.close(), 1000);
      }
      if (
        report != null &&
        report.downloaded > 0 &&
        !mainWindow.isDestroyed()
      ) {
        mainWindow.reload(); // Show the lessons that came from keybr.com.
      }
    });
  });
  // Before closing: hold the window until the sync is done.
  mainWindow.on("close", (event) => {
    if (closeSyncDone || !serverReady) return;
    event.preventDefault();
    if (syncing) return; // Already syncing; closing again is ignored.
    autoSync("close")
      .then((report) => {
        if (process.env.KEYBR_SMOKE_TEST === "1") {
          console.log("SMOKE close-sync", JSON.stringify(report));
        }
      })
      .finally(() => {
        closeSyncDone = true;
        if (mainWindow != null && !mainWindow.isDestroyed()) mainWindow.close();
      });
  });
}

async function main() {
  setupIpc();
  buildMenu();
  blockNetwork();
  createWindow();
  startServer();
  try {
    await waitForServer();
    serverReady = true;
    setupAutoSync();
    mainWindow?.loadURL(`${ORIGIN}/`);
  } catch (err) {
    dialog.showErrorBox("keybr", String(err.message || err));
    app.quit();
  }
}

app.on("before-quit", (event) => {
  // Quit from the menu or keyboard: go through the window's close (and sync)
  // first; the local server is needed for the sync.
  if (
    !closeSyncDone &&
    serverReady &&
    mainWindow != null &&
    !mainWindow.isDestroyed()
  ) {
    event.preventDefault();
    mainWindow.close();
    return;
  }
  quitting = true;
  stopServer();
});

app.on("window-all-closed", () => {
  app.quit();
});

process.on("exit", stopServer);
