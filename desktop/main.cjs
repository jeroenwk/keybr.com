"use strict";

// keybr desktop: runs the ad-free keybr server locally and shows it in a window.
// Works fully offline: every request from the app window that does not go to
// the local server is blocked. The optional keybr.com account link (online.cjs)
// uses its own separate session.

const { app, BrowserWindow, Menu, dialog, ipcMain, shell, session } = require("electron");
const { spawn } = require("node:child_process");
const fs = require("node:fs");
const http = require("node:http");
const path = require("node:path");
const online = require("./online.cjs");

// Fixed ports, so that the page origin (and therefore locally stored
// settings and typing history) stays the same between launches.
const PORT = 47821;
const PORT_WS = 47822;
const ORIGIN = `http://localhost:${PORT}`;

let server = null;
let mainWindow = null;
let quitting = false;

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

function startServer() {
  const dataDir = path.join(app.getPath("userData"), "data");
  fs.mkdirSync(dataDir, { recursive: true });
  const log = fs.openSync(path.join(app.getPath("userData"), "server.log"), "w");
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
    SERVER_PORT: String(PORT),
    SERVER_PORT_WS: String(PORT_WS),
    MAIL_DOMAIN: "localhost",
    MAIL_KEY: "",
    MAIL_FROM_ADDRESS: "user@localhost",
    MAIL_FROM_NAME: "keybr",
  };
  server = spawn(process.execPath, [path.join(serverRoot(), "index.js")], {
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
    if (u.protocol === "data:" || u.protocol === "blob:" || u.protocol === "devtools:") {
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
        { label: "Home", accelerator: "CmdOrCtrl+H", click: () => mainWindow?.loadURL(`${ORIGIN}/`) },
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
  handle("keybr:import", () => online.importFromOnline(ORIGIN));
}

async function main() {
  setupIpc();
  buildMenu();
  blockNetwork();
  createWindow();
  startServer();
  try {
    await waitForServer();
    mainWindow?.loadURL(`${ORIGIN}/`);
  } catch (err) {
    dialog.showErrorBox("keybr", String(err.message || err));
    app.quit();
  }
}

app.on("before-quit", () => {
  quitting = true;
  stopServer();
});

app.on("window-all-closed", () => {
  app.quit();
});

process.on("exit", stopServer);
