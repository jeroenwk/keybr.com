"use strict";

// Exposes a small API to the keybr page for linking the keybr.com account.
// See packages/page-account/lib/DesktopAccountPage.tsx.

const { contextBridge, ipcRenderer } = require("electron");

contextBridge.exposeInMainWorld("keybrDesktop", {
  onlineStatus: () => ipcRenderer.invoke("keybr:online-status"),
  signIn: (url) => ipcRenderer.invoke("keybr:sign-in", url ?? null),
  signOut: () => ipcRenderer.invoke("keybr:sign-out"),
  syncLessons: () => ipcRenderer.invoke("keybr:sync"),
  copySettings: () => ipcRenderer.invoke("keybr:copy-settings"),
  // Says that the page saved the settings; the app then syncs them with keybr.com.
  settingsChanged: () => ipcRenderer.send("keybr:settings-changed"),
});
