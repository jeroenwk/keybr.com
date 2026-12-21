"use strict";

// Unit tests of the settings merge between the app and keybr.com.
//
// Run with: npm test   (in the desktop folder)

const { test } = require("node:test");
const assert = require("node:assert/strict");
const { mergeSettings } = require("../settingssync.cjs");

// The keys stand for settings such as "keyboard.layout".
const nothing = { local: null, online: null, pulled: [], pushed: [] };

test("first sync: both sides get the same settings, keybr.com winning where they differ", () => {
  const r = mergeSettings({ a: 1, c: 3 }, { a: 2, b: 2 }, {});
  const both = { a: 2, b: 2, c: 3 };
  assert.deepEqual(r, {
    local: both,
    online: both,
    base: both,
    pulled: ["a", "b"],
    pushed: ["c"],
    conflicts: ["a"],
  });
  // After that, there is nothing left to do.
  assert.deepEqual(mergeSettings(both, both, r.base), {
    ...nothing,
    base: both,
    conflicts: [],
  });
});

test("first sync, keybr.com has no settings: the app's settings are sent to it", () => {
  assert.deepEqual(mergeSettings({ a: 1 }, {}, {}), {
    ...nothing,
    online: { a: 1 },
    base: { a: 1 },
    pushed: ["a"],
    conflicts: [],
  });
});

test("a setting changed in the app is sent to keybr.com", () => {
  assert.deepEqual(
    mergeSettings({ a: 9, b: 2 }, { a: 1, b: 2 }, { a: 1, b: 2 }),
    {
      ...nothing,
      online: { a: 9, b: 2 },
      base: { a: 9, b: 2 },
      pushed: ["a"],
      conflicts: [],
    },
  );
});

test("a setting changed on keybr.com is taken into the app", () => {
  assert.deepEqual(
    mergeSettings({ a: 1, b: 2 }, { a: 1, b: 5 }, { a: 1, b: 2 }),
    {
      ...nothing,
      local: { a: 1, b: 5 },
      base: { a: 1, b: 5 },
      pulled: ["b"],
      conflicts: [],
    },
  );
});

test("without pull, a change on keybr.com waits for the next sync that pulls", () => {
  const local = { a: 1, b: 2 };
  const online = { a: 1, b: 5 };
  const base = { a: 1, b: 2 };
  // Nothing changes on either side, and nothing is forgotten.
  const later = mergeSettings(local, online, base, { pull: false });
  assert.deepEqual(later, { ...nothing, base, conflicts: [] });
  assert.deepEqual(mergeSettings(local, online, later.base), {
    ...nothing,
    local: online,
    base: online,
    pulled: ["b"],
    conflicts: [],
  });
});

test("changes on both sides, different settings: both are kept", () => {
  assert.deepEqual(
    mergeSettings({ a: 9, b: 2 }, { a: 1, b: 5 }, { a: 1, b: 2 }),
    {
      local: { a: 9, b: 5 },
      online: { a: 9, b: 5 },
      base: { a: 9, b: 5 },
      pulled: ["b"],
      pushed: ["a"],
      conflicts: [],
    },
  );
});

test("the same setting changed on both sides: keybr.com wins", () => {
  assert.deepEqual(
    mergeSettings({ a: 9, b: 2 }, { a: 7, b: 2 }, { a: 1, b: 2 }),
    {
      ...nothing,
      local: { a: 7, b: 2 },
      base: { a: 7, b: 2 },
      pulled: ["a"],
      conflicts: ["a"],
    },
  );
});

test("the same setting changed on both sides, without pull: keybr.com wins later", () => {
  const local = { a: 9, b: 2 };
  const online = { a: 7, b: 2 };
  const base = { a: 1, b: 2 };
  const later = mergeSettings(local, online, base, { pull: false });
  assert.deepEqual(later, { ...nothing, base, conflicts: ["a"] });
  // The app's version is not sent to keybr.com in the meantime.
  assert.deepEqual(mergeSettings(local, online, later.base), {
    ...nothing,
    local: online,
    base: online,
    pulled: ["a"],
    conflicts: ["a"],
  });
});

test("a setting removed on keybr.com is removed in the app", () => {
  assert.deepEqual(mergeSettings({ a: 1, b: 2 }, { a: 1 }, { a: 1, b: 2 }), {
    ...nothing,
    local: { a: 1 },
    base: { a: 1 },
    pulled: ["b"],
    conflicts: [],
  });
});

test("a setting removed in the app is removed on keybr.com", () => {
  assert.deepEqual(mergeSettings({ a: 1 }, { a: 1, b: 2 }, { a: 1, b: 2 }), {
    ...nothing,
    online: { a: 1 },
    base: { a: 1 },
    pushed: ["b"],
    conflicts: [],
  });
});

test("a setting that neither side has any more is forgotten", () => {
  assert.deepEqual(mergeSettings({ a: 1 }, { a: 1 }, { a: 1, b: 2 }), {
    ...nothing,
    base: { a: 1 },
    conflicts: [],
  });
});

test("values are compared by content; the result has a fixed key order", () => {
  const r = mergeSettings(
    { f: [1, 2], o: { y: 1, x: 2 } },
    { o: { x: 2, y: 1 }, f: [1, 2] },
    {},
  );
  assert.deepEqual(r, {
    ...nothing,
    base: { f: [1, 2], o: { y: 1, x: 2 } },
    conflicts: [],
  });
  assert.deepEqual(Object.keys(r.base), ["f", "o"]);
});

test("not settings", () => {
  assert.throws(() => mergeSettings(null, {}, {}), TypeError);
  assert.throws(() => mergeSettings({}, [], {}), TypeError);
  assert.throws(() => mergeSettings({}, {}, null), TypeError);
});
