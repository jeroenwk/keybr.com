"use strict";

// Three-way merge of the settings of the app and of keybr.com.
//
// keybr.com has no "last changed" time or version for settings: it only keeps
// the settings JSON. So instead of comparing times, the settings are remembered
// as both sides had them after the previous sync (`base`). A setting that
// differs from `base` on one side only was changed on that side. A setting that
// differs on both sides was changed on both sides: then keybr.com wins.

/**
 * @param local The settings of the app.
 * @param online The settings on keybr.com.
 * @param base The settings as both sides had them after the previous sync;
 * `{}` at the first sync, which makes keybr.com win where the sides differ.
 * @param pull Whether keybr.com's changes may be applied to the app now. The
 * page in the app holds its own copy of the settings and would save it over a
 * change made behind its back, so keybr.com's changes are only applied together
 * with a page reload. Without `pull`, they wait for the next sync that pulls.
 * @returns The new settings of the app (`local`) and of keybr.com (`online`),
 * `null` where nothing changes; the settings to remember until the next sync
 * (`base`); and the settings taken from keybr.com (`pulled`), sent to keybr.com
 * (`pushed`) and changed on both sides (`conflicts`).
 */
function mergeSettings(local, online, base, { pull = true } = {}) {
  for (const settings of [local, online, base]) {
    if (!isPlainObject(settings)) {
      throw new TypeError();
    }
  }
  const newLocal = { ...local };
  const newOnline = { ...online };
  const newBase = {};
  const pulled = [];
  const pushed = [];
  const conflicts = [];
  const keys = new Set([
    ...Object.keys(local),
    ...Object.keys(online),
    ...Object.keys(base),
  ]);
  for (const key of [...keys].sort()) {
    const l = local[key];
    const o = online[key];
    const b = base[key];
    if (same(l, o)) {
      remember(newBase, key, l);
    } else if (same(o, b)) {
      // Only the app changed it: send it to keybr.com.
      newOnline[key] = l;
      remember(newBase, key, l);
      pushed.push(key);
    } else if (same(l, b)) {
      // Only keybr.com changed it: take it into the app, now or later.
      if (pull) {
        newLocal[key] = o;
        remember(newBase, key, o);
        pulled.push(key);
      } else {
        remember(newBase, key, b);
      }
    } else {
      // Changed on both sides: keybr.com wins, now or later.
      conflicts.push(key);
      if (pull) {
        newLocal[key] = o;
        remember(newBase, key, o);
        pulled.push(key);
      } else {
        remember(newBase, key, b);
      }
    }
  }
  return {
    local: pulled.length > 0 ? clean(newLocal) : null,
    online: pushed.length > 0 ? clean(newOnline) : null,
    base: clean(newBase),
    pulled,
    pushed,
    conflicts,
  };
}

// A setting that neither side has is not remembered.
function remember(settings, key, value) {
  if (value !== undefined) {
    settings[key] = value;
  }
}

// Without settings that neither side has, with the keys in a fixed order.
function clean(settings) {
  return Object.fromEntries(
    Object.keys(settings)
      .sort()
      .filter((key) => settings[key] !== undefined)
      .map((key) => [key, settings[key]]),
  );
}

function isPlainObject(value) {
  return value != null && typeof value === "object" && !Array.isArray(value);
}

// Settings values are JSON; objects are compared by their members, in any order.
function same(a, b) {
  return JSON.stringify(canonical(a)) === JSON.stringify(canonical(b));
}

function canonical(value) {
  if (Array.isArray(value)) {
    return value.map(canonical);
  }
  if (isPlainObject(value)) {
    return Object.fromEntries(
      Object.keys(value)
        .sort()
        .map((key) => [key, canonical(value[key])]),
    );
  }
  return value;
}

module.exports = { mergeSettings };
