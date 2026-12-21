"use strict";

// Unit tests of what the app remembers about the keybr.com accounts.
//
// Run with: npm test   (in the desktop folder)

const { test } = require("node:test");
const assert = require("node:assert/strict");
const { createAccounts } = require("../accounts.cjs");

/** The app, remembering `settings`; what it keeps is in `memory`. */
function app(settings = {}, memory = { ...settings }) {
  const accounts = createAccounts({
    load: () => memory,
    save: (kept) => {
      for (const key of Object.keys(memory)) {
        delete memory[key];
      }
      Object.assign(memory, kept);
    },
  });
  return { accounts, memory };
}

test("the account whose profile the app shows is remembered until the next start", () => {
  const { accounts, memory } = app({ zoomFactor: 1.25 });
  // Never signed in: the profile of the app itself.
  assert.equal(accounts.activeId(), null);

  accounts.show({ id: "abc123", name: "alice" });
  assert.equal(accounts.activeId(), "abc123");
  assert.deepEqual(memory, { zoomFactor: 1.25, activeAccount: "abc123" });

  // After a restart.
  assert.equal(app({}, memory).accounts.activeId(), "abc123");
});

test("the settings base is kept per account", () => {
  const { accounts } = app();
  // No sync yet.
  assert.equal(accounts.base("abc123"), null);

  accounts.synced("abc123", { a: 1 });
  accounts.synced("zzz999", { a: 2 });
  assert.deepEqual(accounts.base("abc123"), { a: 1 });
  assert.deepEqual(accounts.base("zzz999"), { a: 2 });
  assert.equal(accounts.base("other"), null);
});

test("repair: the profile of the app itself belongs to the account it was synced with first", async () => {
  // What the version with one profile for all accounts remembered.
  const { accounts, memory } = app({
    linkedAccount: { id: "abc123", name: "alice" },
    syncedSettings: { a: 1 },
    zoomFactor: 1.25,
  });
  const told = [];
  const setOriginal = async (account) => told.push(account);

  assert.equal(await accounts.repair({ setOriginal }), true);
  assert.deepEqual(told, [{ id: "abc123", name: "alice" }]);
  assert.deepEqual(memory, {
    zoomFactor: 1.25,
    activeAccount: "abc123",
    syncedSettings: { abc123: { a: 1 } },
  });
  assert.deepEqual(accounts.base("abc123"), { a: 1 });
  // The base of another account is not the one of this account.
  assert.equal(accounts.base("zzz999"), null);

  // Again: nothing left to repair.
  assert.equal(await accounts.repair({ setOriginal }), false);
  assert.equal(told.length, 1);
});

test("repair: an account without a name, and without a settings base", async () => {
  const { accounts, memory } = app({ linkedAccount: { id: "abc123" } });
  const told = [];
  await accounts.repair({ setOriginal: async (a) => told.push(a) });
  assert.deepEqual(told, [{ id: "abc123", name: null }]);
  assert.deepEqual(memory, { activeAccount: "abc123" });
  assert.equal(accounts.base("abc123"), null);
});

test("repair: nothing to do when no account was remembered", async () => {
  const { accounts, memory } = app({ zoomFactor: 1 });
  const setOriginal = async () => {
    throw new Error("must not be called");
  };
  assert.equal(await accounts.repair({ setOriginal }), false);
  assert.deepEqual(memory, { zoomFactor: 1 });
});

test("repair: when the server cannot be told, nothing is changed", async () => {
  const settings = {
    linkedAccount: { id: "abc123", name: "alice" },
    syncedSettings: { a: 1 },
  };
  const { accounts, memory } = app(settings);
  await assert.rejects(
    accounts.repair({
      setOriginal: async () => {
        throw new Error("HTTP 500");
      },
    }),
    /HTTP 500/,
  );
  // Tried again when the app starts.
  assert.deepEqual(memory, settings);
});
