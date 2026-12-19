"use strict";

// Link to the user's keybr.com online account.
//
// Signing in happens in a separate window with its own persistent session
// ("persist:keybr-online"), so the keybr.com login is remembered between
// launches and is completely separate from the offline app window, which
// stays blocked from the internet. Only these functions talk to keybr.com.

const { BrowserWindow, app, dialog, session, shell } = require("electron");

const ONLINE = "https://www.keybr.com";

// Ads and trackers are blocked on keybr.com too. (Paddle must stay allowed:
// keybr.com's account page fails to load without it.)
const BLOCKED_HOSTS = [
  "a.pub.network",
  "pub.network",
  "googletagmanager.com",
  "google-analytics.com",
  "googlesyndication.com",
  "doubleclick.net",
  "adservice.google.com",
  "static.cloudflareinsights.com",
  "consent.cookiebot.com",
  "consentcdn.cookiebot.com",
];

const GOOGLE_HELP =
  "Use “Sign in with e-mail” instead, with the same e-mail address as your " +
  "Google account: keybr.com recognizes accounts by e-mail address, so you " +
  "get the same account and data.\n\n" +
  "keybr.com then sends you an e-mail with a login link. Copy that link " +
  "(right-click → Copy link) and paste it in the app’s Account page, " +
  "under “Paste the login link”.";

let onlineSession = null;

function getSession() {
  if (onlineSession == null) {
    onlineSession = session.fromPartition("persist:keybr-online");
    // A regular browser user agent, so that sign-in providers accept the window.
    onlineSession.setUserAgent(
      app.userAgentFallback.replace(/\s(Electron|keybr)\/\S+/g, ""),
    );
    onlineSession.webRequest.onBeforeRequest((details, callback) => {
      let host = "";
      try {
        host = new URL(details.url).hostname;
      } catch {}
      const blocked = BLOCKED_HOSTS.some(
        (h) => host === h || host.endsWith("." + h),
      );
      callback({ cancel: blocked });
    });
  }
  return onlineSession;
}

function onlineFetch(path, init = {}) {
  return getSession().fetch(ONLINE + path, {
    credentials: "include",
    cache: "no-store",
    ...init,
  });
}

async function status() {
  let res;
  try {
    res = await onlineFetch("/_/sync/settings");
  } catch (err) {
    return { state: "offline", message: String(err.message || err) };
  }
  if (res.status === 401 || res.status === 403) {
    return { state: "signed-out" };
  }
  if (!res.ok) {
    return { state: "offline", message: `HTTP ${res.status}` };
  }
  return { state: "signed-in", name: await accountName() };
}

async function accountName() {
  try {
    const res = await onlineFetch("/account");
    const html = await res.text();
    const m = /var __PAGE_DATA__ = (\{.*?\});<\/script>/s.exec(html);
    if (m) {
      const data = JSON.parse(m[1]);
      return data?.publicUser?.name ?? data?.user?.name ?? null;
    }
  } catch {}
  return null;
}

function signIn(parent, url) {
  return new Promise((resolve) => {
    const win = new BrowserWindow({
      parent,
      width: 960,
      height: 780,
      title: "Sign in to keybr.com",
      autoHideMenuBar: true,
      webPreferences: {
        session: getSession(),
        contextIsolation: true,
        nodeIntegration: false,
        sandbox: true,
      },
    });
    win.webContents.setWindowOpenHandler(({ url }) => {
      if (/^https?:/.test(url)) shell.openExternal(url);
      return { action: "deny" };
    });
    let done = false;
    const finish = async () => {
      if (done) return;
      done = true;
      resolve(await status());
    };
    // Close the window by itself as soon as the sign-in succeeded.
    const check = async (_event, navUrl) => {
      if (done || !String(navUrl).startsWith(ONLINE)) return;
      const s = await status();
      if (s.state === "signed-in" && !win.isDestroyed()) {
        win.close();
      }
    };
    // Google refuses sign-in inside apps ("This browser or app may not be
    // secure"). Explain the e-mail alternative instead of showing that error.
    const guardGoogle = (event, navUrl) => {
      let host = "";
      try {
        host = new URL(navUrl).hostname;
      } catch {}
      if (host === "accounts.google.com") {
        event.preventDefault();
        dialog
          .showMessageBox(win, {
            type: "info",
            title: "Google sign-in is not possible here",
            message: "Google does not allow signing in from inside apps.",
            detail: GOOGLE_HELP,
            buttons: ["OK"],
          })
          .catch(() => {});
      }
    };
    win.webContents.on("will-navigate", guardGoogle);
    win.webContents.on("will-redirect", guardGoogle);
    win.webContents.on("did-navigate", check);
    win.webContents.on("did-navigate-in-page", check);
    win.on("closed", finish);
    const target =
      url && /^https:\/\/(www\.)?keybr\.com\//.test(url)
        ? url
        : `${ONLINE}/account`;
    win.loadURL(target).catch(() => {});
  });
}

async function signOut() {
  try {
    await onlineFetch("/auth/logout", { redirect: "manual" });
  } catch {}
  await getSession().clearStorageData();
  return { state: "signed-out" };
}

async function importFromOnline(localOrigin) {
  const res = await onlineFetch("/_/sync/data");
  if (res.status === 401 || res.status === 403) {
    throw new Error("Not signed in to keybr.com.");
  }
  let data = Buffer.alloc(0);
  if (res.ok) {
    data = Buffer.from(await res.arrayBuffer());
  } else if (res.status !== 404) {
    throw new Error(`keybr.com answered with HTTP ${res.status}.`);
  }
  let report = { received: 0, imported: 0, skipped: 0 };
  if (data.length > 0) {
    const local = await fetch(`${localOrigin}/_/desktop/import`, {
      method: "POST",
      headers: { "Content-Type": "application/octet-stream" },
      body: data,
    });
    if (!local.ok) {
      throw new Error(`Import failed (HTTP ${local.status}).`);
    }
    report = await local.json();
  }
  // Settings (keyboard layout, lesson options, theme, ...).
  let settings = false;
  const sres = await onlineFetch("/_/sync/settings");
  if (sres.ok) {
    const json = await sres.json();
    if (json && typeof json === "object" && Object.keys(json).length > 0) {
      const local = await fetch(`${localOrigin}/_/sync/settings`, {
        method: "PUT",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(json),
      });
      settings = local.ok;
    }
  }
  return { ...report, settings };
}

module.exports = { status, signIn, signOut, importFromOnline };
