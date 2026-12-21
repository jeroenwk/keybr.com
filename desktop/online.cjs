"use strict";

// Link to the user's keybr.com online account.
//
// Signing in happens in a separate window with its own persistent session
// ("persist:keybr-online"), so the keybr.com login is remembered between
// launches and is completely separate from the offline app window, which
// stays blocked from the internet. Only these functions talk to keybr.com.

const { BrowserWindow, app, dialog, session, shell } = require("electron");
const { mergeSettings } = require("./settingssync.cjs");

// Overridable for tests only.
const ONLINE = process.env.KEYBR_ONLINE_URL || "https://www.keybr.com";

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
    // Never hang the app on a slow or broken connection.
    signal: AbortSignal.timeout(init.timeout ?? 20000),
    ...init,
  });
}

async function status() {
  let res;
  try {
    res = await onlineFetch("/_/sync/settings", { timeout: 8000 });
  } catch (err) {
    return { state: "offline", message: String(err.message || err) };
  }
  if (res.status === 401 || res.status === 403) {
    return { state: "signed-out" };
  }
  if (!res.ok) {
    return { state: "offline", message: `HTTP ${res.status}` };
  }
  const account = await accountInfo();
  return { state: "signed-in", name: account?.name ?? null };
}

/**
 * The signed-in keybr.com account, `{ id, name, imageUrl }` as keybr.com shows
 * it (with the name and the picture of the sign-in provider, if any), or null
 * if unknown.
 */
async function accountInfo() {
  try {
    const res = await onlineFetch("/account");
    const html = await res.text();
    const m = /var __PAGE_DATA__ = (\{.*?\});<\/script>/s.exec(html);
    if (m) {
      const data = JSON.parse(m[1]);
      const user = data?.publicUser ?? data?.user;
      if (user?.id != null) {
        return {
          id: String(user.id),
          name: user.name ?? null,
          imageUrl: user.imageUrl ?? null,
        };
      }
    }
  } catch {}
  return null;
}

/**
 * The account which is signed in to keybr.com: `{ id, name, imageUrl }`, as
 * `accountInfo()` gives it. `account` is that account, when it is known
 * already: it is not looked up again then. Throws when nobody is signed in.
 */
async function checkAccount(account = null) {
  const current = account ?? (await accountInfo());
  if (current == null) {
    const res = await onlineFetch("/_/sync/settings", { timeout: 8000 });
    if (res.status === 401 || res.status === 403) {
      throw new Error("Not signed in to keybr.com.");
    }
    throw new Error(
      "Cannot tell which keybr.com account is signed in. Nothing was synced.",
    );
  }
  return current;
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

async function downloadOnlineData() {
  const res = await onlineFetch("/_/sync/data");
  if (res.status === 401 || res.status === 403) {
    throw new Error("Not signed in to keybr.com.");
  }
  if (res.status === 404) {
    return Buffer.alloc(0);
  }
  if (!res.ok) {
    throw new Error(`keybr.com answered with HTTP ${res.status}.`);
  }
  return Buffer.from(await res.arrayBuffer());
}

/**
 * Two-way sync of lessons with keybr.com:
 * online-only lessons are added to the app, then app-only lessons are
 * uploaded to keybr.com after the user confirms. Safe to run repeatedly.
 * Syncs the profile of the signed-in account, so `useProfile()` has to come
 * first.
 */
async function syncLessons(
  localOrigin,
  parent,
  { confirm = confirmUpload, onProgress = () => {}, account = null } = {},
) {
  onProgress(0.05, "Checking the keybr.com account…");
  await checkAccount(account);
  onProgress(0.1, "Downloading lessons from keybr.com…");
  const online = await downloadOnlineData();
  onProgress(0.4, "Merging with the lessons in the app…");
  const local = await fetch(`${localOrigin}/_/desktop/sync`, {
    method: "POST",
    headers: { "Content-Type": "application/octet-stream" },
    body: online,
  });
  if (!local.ok) {
    throw new Error(`Sync failed in the app (HTTP ${local.status}).`);
  }
  const plan = await local.json();
  let uploaded = 0;
  let uploadCancelled = false;
  if (plan.upload.count > 0) {
    if (await confirm(parent, plan.upload.count)) {
      const { batches } = plan.upload;
      for (const [i, batch] of batches.entries()) {
        onProgress(
          0.5 + (0.5 * i) / batches.length,
          `Uploading ${plan.upload.count} lessons to keybr.com` +
            (batches.length > 1
              ? ` (part ${i + 1} of ${batches.length})…`
              : "…"),
        );
        const res = await onlineFetch("/_/sync/data", {
          method: "POST",
          headers: { "Content-Type": "application/octet-stream" },
          body: Buffer.from(batch.data, "base64"),
        });
        if (!res.ok) {
          throw new Error(
            `Upload to keybr.com failed (HTTP ${res.status}) after ` +
              `${uploaded} lessons. Sync again to continue.`,
          );
        }
        uploaded += batch.count;
      }
    } else {
      uploadCancelled = true;
    }
  }
  onProgress(1, "Done.");
  return {
    downloaded: plan.imported,
    toUpload: plan.upload.count,
    uploaded,
    uploadCancelled,
  };
}

async function confirmUpload(parent, count) {
  const { response } = await dialog.showMessageBox(parent, {
    type: "question",
    title: "Upload to keybr.com",
    message:
      `Upload ${count} lesson${count === 1 ? "" : "s"} ` +
      "from this app to your keybr.com profile?",
    detail:
      "These lessons were typed in the app and are not on keybr.com yet. " +
      "They will also count for the keybr.com high scores.",
    buttons: ["Upload", "Not now"],
    defaultId: 0,
    cancelId: 1,
  });
  return response === 0;
}

/**
 * Two-way sync of the settings with keybr.com. The first time, the app takes
 * the keybr.com settings. Later, settings changed in the app are sent to
 * keybr.com, and settings changed on keybr.com are taken into the app.
 * See settingssync.cjs for how changes on both sides are combined.
 *
 * `base` is the settings as both sides had them after the previous sync, or
 * null at the first sync; the returned `base` is to be kept until the next
 * sync. With `pull` false, changes made on keybr.com are not applied to the
 * app: the page holds its own copy of the settings. They are applied by the
 * next sync with `pull`.
 *
 * Returns which settings were taken from keybr.com (`pulled`), sent to keybr.com
 * (`pushed`) and changed on both sides (`conflicts`), and the new `base`.
 *
 * Syncs the profile of the signed-in account, so `useProfile()` has to come
 * first.
 */
async function syncSettings(
  localOrigin,
  { base = null, pull = true, account = null } = {},
) {
  await checkAccount(account);
  const [local, online] = await Promise.all([
    fetchLocalSettings(localOrigin),
    fetchOnlineSettings(),
  ]);
  const merged = mergeSettings(local, online, base ?? {}, { pull });
  if (merged.local != null) {
    await putLocalSettings(localOrigin, merged.local);
  }
  if (merged.online != null) {
    await putOnlineSettings(merged.online);
  }
  return {
    pulled: merged.pulled,
    pushed: merged.pushed,
    conflicts: merged.conflicts,
    base: merged.base,
  };
}

/** One-way: replaces the app settings with the keybr.com settings. */
async function copySettings(localOrigin, { account = null } = {}) {
  await checkAccount(account);
  const json = await fetchOnlineSettings();
  if (Object.keys(json).length === 0) {
    return { copied: false };
  }
  await putLocalSettings(localOrigin, json);
  return { copied: true };
}

// The picture as last downloaded, by its address: syncs see the same one.
let picture = null;

/**
 * Makes the app show the profile of the account, with its lessons and its
 * settings: each keybr.com account has a profile of its own in the app, made
 * when the account signs in here for the first time (and filled by a sync).
 * Then the profile gets the name and the picture of the account.
 *
 * Returns whether the app shows another profile than before (`switched`), and
 * whether the profile changed (`changed`): a page that is open shows the
 * previous profile until it is reloaded. `account` is as `checkAccount()`
 * returns it.
 */
async function useProfile(localOrigin, account) {
  const res = await fetch(`${localOrigin}/_/desktop/account`, {
    method: "PUT",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({
      id: account.id,
      name: account.name?.substring(0, 64) ?? null,
    }),
  });
  if (!res.ok) {
    throw new Error(
      `Opening the profile of the keybr.com account in the app failed ` +
        `(HTTP ${res.status}).`,
    );
  }
  const profile = await res.json();
  try {
    profile.changed =
      (await pushProfile(localOrigin, account)) || profile.changed;
  } catch (err) {
    // Not worth stopping for: the profile is only how the account is shown.
    console.error("keybr: could not take the keybr.com profile", err);
  }
  return profile;
}

/**
 * Makes the profile of the app itself belong to the account. Said once by an
 * app which had one profile for all accounts, and remembered which account
 * that profile was synced with first. `account` is `{ id, name }`.
 */
async function setOriginalProfile(localOrigin, account) {
  const res = await fetch(`${localOrigin}/_/desktop/account/original`, {
    method: "PUT",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({
      id: account.id,
      name: account.name?.substring(0, 64) ?? null,
    }),
  });
  if (!res.ok) {
    throw new Error(
      `Linking the profile of the app to its keybr.com account failed ` +
        `(HTTP ${res.status}).`,
    );
  }
}

/**
 * Gives the profile which the app shows the name and the picture of the
 * account, in the header of every page. The app window is kept off the
 * internet, so the picture (which keybr.com or the sign-in provider hosts) is
 * downloaded here and given to the local server, which serves it with the
 * pages. `account` is as `checkAccount()` returns it.
 *
 * Returns whether the profile changed: a page that is open shows the previous
 * profile until it is reloaded.
 */
async function pushProfile(localOrigin, account) {
  const image = await downloadPicture(account.imageUrl);
  const res = await fetch(`${localOrigin}/_/desktop/profile`, {
    method: "PUT",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({
      id: account.id,
      name: account.name?.substring(0, 64) ?? null,
      hasPicture: account.imageUrl != null,
      image: image?.toString("base64") ?? null,
    }),
  });
  if (!res.ok) {
    throw new Error(
      `Saving the keybr.com profile in the app failed (HTTP ${res.status}).`,
    );
  }
  return (await res.json()).changed;
}

/**
 * Downloads a picture from keybr.com or from the sign-in provider (Google,
 * Facebook). Null if it cannot be had: the app keeps the picture it has then.
 */
async function downloadPicture(url) {
  if (url == null) return null;
  if (picture?.url === url) return picture.data;
  try {
    if (!isPictureAddress(url)) return null;
    const res = await getSession().fetch(url, {
      credentials: "omit", // A public picture: no cookies go with it.
      cache: "no-store",
      signal: AbortSignal.timeout(10000),
    });
    if (
      !res.ok ||
      !/^image\/(png|jpe?g|gif|webp)\b/.test(
        res.headers.get("content-type") ?? "",
      )
    ) {
      return null;
    }
    const data = Buffer.from(await res.arrayBuffer());
    if (data.length === 0 || data.length > 1048576) return null;
    picture = { url, data };
    return data;
  } catch {
    return null; // Offline, or the picture is gone.
  }
}

/** Only pictures from a secure server: https anywhere, or keybr.com itself. */
function isPictureAddress(url) {
  try {
    const { protocol, origin } = new URL(url);
    return (
      protocol === "https:" ||
      (protocol === "http:" && origin === new URL(ONLINE).origin)
    );
  } catch {
    return false;
  }
}

/** The keybr.com settings; `{}` if the account has none. */
async function fetchOnlineSettings() {
  const res = await onlineFetch("/_/sync/settings");
  if (res.status === 401 || res.status === 403) {
    throw new Error("Not signed in to keybr.com.");
  }
  if (!res.ok) {
    throw new Error(`keybr.com answered with HTTP ${res.status}.`);
  }
  return asSettings(await res.json());
}

/** The settings of the app's local account; `{}` if it has none. */
async function fetchLocalSettings(localOrigin) {
  const res = await fetch(`${localOrigin}/_/sync/settings`);
  if (!res.ok) {
    throw new Error(`Reading the settings failed (HTTP ${res.status}).`);
  }
  return asSettings(await res.json());
}

async function putLocalSettings(localOrigin, json) {
  const res = await fetch(`${localOrigin}/_/sync/settings`, {
    method: "PUT",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(json),
  });
  if (!res.ok) {
    throw new Error(`Saving settings failed (HTTP ${res.status}).`);
  }
}

async function putOnlineSettings(json) {
  const res = await onlineFetch("/_/sync/settings", {
    method: "PUT",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(json),
  });
  if (!res.ok) {
    throw new Error(`keybr.com answered with HTTP ${res.status}.`);
  }
}

function asSettings(json) {
  return json != null && typeof json === "object" && !Array.isArray(json)
    ? json
    : {};
}

module.exports = {
  status,
  signIn,
  signOut,
  syncLessons,
  syncSettings,
  copySettings,
  checkAccount,
  useProfile,
  setOriginalProfile,
};
