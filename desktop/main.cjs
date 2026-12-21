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
  screen,
  shell,
  session,
} = require("electron");
const { spawn } = require("node:child_process");
const fs = require("node:fs");
const http = require("node:http");
const net = require("node:net");
const os = require("node:os");
const path = require("node:path");
const { createAccounts } = require("./accounts.cjs");
const online = require("./online.cjs");
const { openProgress } = require("./progress.cjs");

// Fixed port, so that the page origin (and therefore locally stored
// settings and typing history) stays the same between launches.
// Not 47821: ZCode listens on that port.
const PORT = Number(process.env.KEYBR_PORT) || 47831; // Overridable for tests.
const ORIGIN = `http://localhost:${PORT}`;

if (process.env.KEYBR_USER_DATA) {
  // Test hook: keep the app's data and settings in another folder.
  app.setPath("userData", process.env.KEYBR_USER_DATA);
}

let server = null;
let mainWindow = null;
let quitting = false;
let restarting = false;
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

// Desktop app settings, kept in the app's data folder.
function settingsFile() {
  return path.join(app.getPath("userData"), "desktop-settings.json");
}

function loadSettings() {
  try {
    return JSON.parse(fs.readFileSync(settingsFile(), "utf8"));
  } catch {
    return {};
  }
}

function saveSettings(settings) {
  fs.writeFileSync(settingsFile(), JSON.stringify(settings, null, 2));
}

// Each keybr.com account has its own profile in the app: its lessons and its
// settings. The app shows the profile of the account which signed in last, and
// keeps showing it when that account signs out. This is what the app remembers
// about the accounts (see accounts.cjs).
const accounts = createAccounts({ load: loadSettings, save: saveSettings });

// False until the profile of the app itself is made to belong to the account
// it was synced with first, as an app with one profile for all accounts
// remembered it (see linkProfiles).
let profilesLinked = false;

/**
 * Server mode: other computers on the local network can use this keybr,
 * signed in to this app's account, by opening one of `networkUrls()`.
 */
function isShared() {
  return loadSettings().shareOnNetwork === true;
}

function networkUrls() {
  const urls = [];
  for (const addresses of Object.values(os.networkInterfaces())) {
    for (const { family, address, internal } of addresses ?? []) {
      if (!internal && (family === "IPv4" || family === 4)) {
        urls.push(`http://${address}:${PORT}/`);
      }
    }
  }
  return urls;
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
    COOKIE_DOMAIN: "", // Host-only: also at the network address, when shared.
    COOKIE_SECURE: "false",
    DATA_DIR: dataDir,
    DATABASE_CLIENT: "sqlite",
    DATABASE_FILENAME: path.join(dataDir, "database.sqlite"),
    // Loopback only, unless shared: then not reachable from the network, and
    // Windows Firewall does not ask for (admin) permission to allow it.
    // Empty: all network interfaces.
    SERVER_HOST: isShared() ? "" : "127.0.0.1",
    SERVER_PORT: String(PORT),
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
    if (!quitting && !restarting) {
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

// Resolves once nothing accepts connections on the port any more.
function waitForPortFree(port, timeoutMs = 15000) {
  const started = Date.now();
  return new Promise((resolve, reject) => {
    const attempt = () => {
      const socket = net.connect({ host: "127.0.0.1", port });
      socket.once("connect", () => {
        socket.destroy();
        if (Date.now() - started > timeoutMs) {
          reject(new Error("The local keybr server did not stop in time."));
        } else {
          setTimeout(attempt, 200);
        }
      });
      socket.once("error", () => resolve());
    };
    attempt();
  });
}

// Restarts the local server, e.g. to listen on other network interfaces.
async function restartServer() {
  restarting = true;
  serverReady = false;
  buildMenu(); // No changes to sharing while restarting.
  try {
    const old = server;
    if (old) {
      const exited = new Promise((resolve) => old.once("exit", resolve));
      stopServer();
      await exited;
    }
    await waitForPortFree(PORT);
    startServer();
    await waitForServer();
    serverReady = true;
  } finally {
    restarting = false;
  }
}

async function setShared(shared) {
  saveSettings({ ...loadSettings(), shareOnNetwork: shared });
  try {
    await restartServer();
    buildMenu(); // Enable the checkbox again.
    mainWindow?.reload();
  } catch (err) {
    dialog.showErrorBox("keybr", String(err.message || err));
    app.quit();
    return;
  }
  if (shared) showNetworkAddress();
}

function showNetworkAddress() {
  if (mainWindow == null || mainWindow.isDestroyed()) return;
  const urls = networkUrls();
  if (!isShared()) {
    dialog.showMessageBox(mainWindow, {
      type: "info",
      message: "keybr is not shared",
      detail:
        'Turn on Share → "Share on Local Network" to use keybr from other ' +
        "computers on your network.",
    });
  } else if (urls.length === 0) {
    dialog.showMessageBox(mainWindow, {
      type: "warning",
      message: "This computer is not connected to a network",
      detail:
        "keybr is shared, but there is no network address to open it at. " +
        "Connect to a network, then look again.",
    });
  } else {
    dialog.showMessageBox(mainWindow, {
      type: "info",
      message: "keybr is shared on your local network",
      detail:
        "On another computer on the same network, open this address in a " +
        `web browser:\n\n${urls.join("\n")}\n\n` +
        "It uses this app's account: lessons typed there are saved here, " +
        "and synced with keybr.com from this app. Keep this app open while " +
        "others use it. Anyone on the network can open it while sharing is on.",
    });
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

// keybr's text is small on today's high-resolution screens, so the app
// starts zoomed in. Changing the zoom (Ctrl+=, Ctrl+-, Ctrl+wheel) is
// remembered; Ctrl+0 goes back to this default.
const DEFAULT_ZOOM = 1.25;
const ZOOM_STEPS = [0.8, 0.9, 1, 1.1, 1.25, 1.4, 1.6, 1.8, 2, 2.4, 3];

function zoomFactor() {
  const zoom = Number(loadSettings().zoomFactor);
  return zoom >= ZOOM_STEPS[0] && zoom <= ZOOM_STEPS.at(-1)
    ? zoom
    : DEFAULT_ZOOM;
}

function setZoom(zoom) {
  saveSettings({ ...loadSettings(), zoomFactor: zoom });
  mainWindow?.webContents.setZoomFactor(zoom);
}

function zoomBy(direction) {
  const zoom = zoomFactor();
  const next =
    direction > 0
      ? ZOOM_STEPS.find((step) => step > zoom + 0.001)
      : ZOOM_STEPS.findLast((step) => step < zoom - 0.001);
  if (next != null) setZoom(next);
}

/**
 * Ctrl+= / Ctrl++ (zoom in), Ctrl+- (zoom out), Ctrl+0 (default size).
 * Menu accelerators miss some of these keys on layouts such as French AZERTY,
 * where "-" is on the 6 key and "0" needs Shift, so they are matched here
 * by the character typed and by the key position, number pad included.
 */
function handleZoomKeys(event, input) {
  if (input.type !== "keyDown" || !(input.control || input.meta) || input.alt) {
    return;
  }
  const { key, code } = input;
  if (key === "=" || key === "+" || code === "Equal" || code === "NumpadAdd") {
    zoomBy(1);
  } else if (key === "-" || code === "Minus" || code === "NumpadSubtract") {
    zoomBy(-1);
  } else if (key === "0" || code === "Digit0" || code === "Numpad0") {
    setZoom(DEFAULT_ZOOM);
  } else {
    return;
  }
  event.preventDefault();
}

/** A window size that leaves room for the zoomed-in pages. */
function windowSize() {
  const { width, height } = screen.getPrimaryDisplay().workAreaSize;
  return {
    width: Math.max(800, Math.min(Math.round(1280 * DEFAULT_ZOOM), width - 80)),
    height: Math.max(
      600,
      Math.min(Math.round(860 * DEFAULT_ZOOM), height - 60),
    ),
  };
}

function createWindow() {
  mainWindow = new BrowserWindow({
    ...windowSize(),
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
  // Every page load resets the zoom, so set it again each time.
  mainWindow.webContents.on("did-finish-load", () => {
    mainWindow?.webContents.setZoomFactor(zoomFactor());
  });
  mainWindow.webContents.on("before-input-event", handleZoomKeys);
  // Ctrl+mouse wheel, and pinch on a touchpad.
  mainWindow.webContents.on("zoom-changed", (_event, direction) => {
    zoomBy(direction === "in" ? 1 : -1);
  });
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
        // The keys are handled in handleZoomKeys(), which works with every
        // keyboard layout; the menu only shows them.
        {
          label: "Default Size",
          accelerator: "CmdOrCtrl+0",
          registerAccelerator: false,
          click: () => setZoom(DEFAULT_ZOOM),
        },
        {
          label: "Zoom In",
          accelerator: "CmdOrCtrl+=",
          registerAccelerator: false,
          click: () => zoomBy(1),
        },
        {
          label: "Zoom Out",
          accelerator: "CmdOrCtrl+-",
          registerAccelerator: false,
          click: () => zoomBy(-1),
        },
        { type: "separator" },
        { role: "togglefullscreen" },
        { role: "toggleDevTools" },
      ],
    },
    { role: "editMenu" },
    {
      label: "Share",
      submenu: [
        {
          label: "Share on Local Network",
          type: "checkbox",
          checked: isShared(),
          enabled: serverReady,
          click: (item) => setShared(item.checked),
        },
        {
          label: "Show Network Address…",
          enabled: isShared(),
          click: () => showNetworkAddress(),
        },
      ],
    },
    { role: "windowMenu" },
  ];
  Menu.setApplicationMenu(Menu.buildFromTemplate(template));
}

function setupIpc() {
  // Only the local keybr page in the app window may use these.
  const allowed = (event) =>
    String(event.senderFrame?.url ?? "").startsWith(`${ORIGIN}/`);
  const handle = (channel, fn) => {
    ipcMain.handle(channel, (event, ...args) => {
      if (!allowed(event)) {
        throw new Error("Not allowed");
      }
      return fn(...args);
    });
  };
  const on = (channel, fn) => {
    ipcMain.on(channel, (event, ...args) => {
      if (allowed(event)) {
        fn(...args);
      }
    });
  };
  handle("keybr:online-status", () => online.status());
  handle("keybr:sign-in", async (url) => {
    const status = await online.signIn(mainWindow, url);
    if (status.state === "signed-in") {
      await showSignedInProfile();
    }
    return status;
  });
  // The app keeps showing the profile of the account which signed in last:
  // its lessons, typed meanwhile, are synced when it signs in again.
  handle("keybr:sign-out", () => online.signOut());
  handle("keybr:sync", async () => {
    if (syncing) throw new Error("A sync is already running.");
    syncing = true;
    try {
      return await syncWithKeybr("manual", {});
    } finally {
      syncing = false;
    }
  });
  handle("keybr:copy-settings", () => online.copySettings(ORIGIN));
  on("keybr:settings-changed", settingsChanged);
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

// Settings changed in the app are sent to keybr.com a moment later, so that a
// few quick changes go in one request.
let settingsTimer = null;
let settingsPush = null;

/**
 * A setting changed in the app (the page says so after saving it): send the
 * settings to keybr.com. Quietly does nothing when offline or not signed in to
 * keybr.com; the next full sync sends them.
 */
function settingsChanged() {
  clearTimeout(settingsTimer);
  settingsTimer = setTimeout(pushSettings, 3000);
}

async function pushSettings() {
  settingsTimer = null;
  if (syncing) {
    // A full sync is running: try again when it is done.
    settingsTimer = setTimeout(pushSettings, 1000);
    return;
  }
  const push = (settingsPush ?? Promise.resolve()).then(async () => {
    try {
      const { base } = await online.syncSettings(ORIGIN, {
        base: accounts.base(accounts.activeId()),
        pull: false,
      });
      accounts.synced(accounts.activeId(), base);
    } catch {
      // Offline or not signed in to keybr.com: the next full sync sends them.
    }
  });
  settingsPush = push;
  await push;
  if (settingsPush === push) {
    settingsPush = null;
  }
}

/**
 * Syncs the profile, the settings and the lessons with keybr.com. Settings
 * changed on keybr.com are only applied to the app (`when` is not "close")
 * together with a page reload: the page holds its own copy of the settings.
 */
async function syncWithKeybr(when, { confirm, onProgress = () => {} } = {}) {
  requireLinkedProfiles();
  if (settingsPush != null) {
    await settingsPush; // Let a sync of the settings finish first.
  }
  onProgress(0.02, "Checking the keybr.com account…");
  const account = await online.checkAccount();
  onProgress(0.04, "Opening the profile of the keybr.com account…");
  const profile = await useProfile(account);
  onProgress(0.06, "Syncing settings with keybr.com…");
  const settings = await online.syncSettings(ORIGIN, {
    account,
    base: accounts.base(account.id),
    pull: when !== "close",
  });
  accounts.synced(account.id, settings.base);
  const lessons = await online.syncLessons(ORIGIN, mainWindow, {
    confirm,
    account,
    onProgress: (fraction, text) => onProgress(0.08 + fraction * 0.92, text),
  });
  return {
    ...lessons,
    settingsPulled: settings.pulled.length,
    settingsPushed: settings.pushed.length,
    profileChanged: profile.changed,
  };
}

/** Makes the app show the profile of the account (see online.cjs). */
async function useProfile(account) {
  const profile = await online.useProfile(ORIGIN, account);
  accounts.show(account);
  return profile;
}

/**
 * After a sign-in: the app shows the profile of the account which signed in.
 * When that is another profile than before, it is synced with keybr.com right
 * away, with a progress window: a profile which is new here is empty until
 * then. Uploads without asking, as the sync at startup does.
 */
async function showSignedInProfile() {
  // Let a sync which is running (as when the app started just before) finish
  // first: it may still be syncing the profile of another account.
  for (let i = 0; syncing && i < 120; i++) {
    await sleep(500);
  }
  if (syncing) throw new Error("A sync is already running.");
  syncing = true;
  let progress = null;
  try {
    requireLinkedProfiles();
    const account = await online.checkAccount();
    if (!(await useProfile(account)).switched) return;
    progress = await openProgress(mainWindow, "Syncing with keybr.com");
    await withTimeout(
      syncWithKeybr("sign-in", {
        confirm: async () => true,
        onProgress: (fraction, text) => progress.update(fraction, text),
      }),
      120000,
      "The sync",
    );
    await sleep(500); // Let "Done." be seen.
  } catch (err) {
    progress?.error(
      `Sync failed: ${err.message || err}. Your lessons are safe in the ` +
        `app; they will be synced next time.`,
    );
    await sleep(3000);
  } finally {
    progress?.close();
    syncing = false;
  }
}

/**
 * Once, after the version which had one profile for all keybr.com accounts:
 * the profile of the app itself is made to belong to the account it was synced
 * with first, as that version remembered it (see accounts.cjs). Until the
 * server has been told, nothing is synced: the profile of the app could be
 * taken for that of the account which signed in last.
 */
async function linkProfiles() {
  try {
    await accounts.repair({
      setOriginal: (account) => online.setOriginalProfile(ORIGIN, account),
    });
    profilesLinked = true;
  } catch (err) {
    console.error("keybr: could not link the profile to its account", err);
  }
}

function requireLinkedProfiles() {
  if (!profilesLinked) {
    throw new Error(
      "The profile of this app could not be linked to its keybr.com " +
        "account. Nothing was synced; restart the app to try again.",
    );
  }
}

/**
 * Syncs the profile, the settings and the lessons with keybr.com, with a
 * progress window, if the app is signed in to keybr.com and it can be reached.
 * Does nothing otherwise (offline, or signed out: the app keeps showing the
 * profile it has). Uploads without asking: automatic sync is what the user
 * chose. Returns the sync report, or null if there was no sync.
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
    // Offline, or signed out of keybr.com: the app keeps the profile it shows.
    if (status.state !== "signed-in") return null;
    progress ??= await openProgress(mainWindow, title);
    const report = await withTimeout(
      syncWithKeybr(when, {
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
        `app; they will be synced next time.`,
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
        (report.downloaded > 0 ||
          report.settingsPulled > 0 ||
          report.profileChanged) &&
        !mainWindow.isDestroyed()
      ) {
        mainWindow.reload(); // Show the lessons, settings and profile from keybr.com.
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
    buildMenu(); // Sharing can be changed now.
    await linkProfiles();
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
