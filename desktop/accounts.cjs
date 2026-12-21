"use strict";

// What the app remembers about the keybr.com accounts, in its settings file
// (desktop-settings.json, see main.cjs): the account whose profile it shows,
// and for each account the settings as the app and keybr.com both had them
// after the previous settings sync (the `base`, see settingssync.cjs). The base
// is kept per account, as each account has its own profile with its own
// settings.

/**
 * `load()` gives what the app remembers, `save(settings)` keeps all of it.
 */
function createAccounts({ load, save }) {
  /** Keeps a change on top of what the app remembers. */
  const keep = (change) => save({ ...load(), ...change });
  return {
    /**
     * The keybr.com account whose profile the app shows; null for the profile
     * of the app itself, which belongs to no account.
     */
    activeId() {
      return load().activeAccount ?? null;
    },

    /** The app shows the profile of the account from now on. */
    show(account) {
      keep({ activeAccount: account.id });
    },

    /**
     * The settings as the app and keybr.com both had them after the previous
     * settings sync with the account; null if there was no sync yet.
     */
    base(accountId) {
      return load().syncedSettings?.[accountId] ?? null;
    },

    synced(accountId, base) {
      keep({
        syncedSettings: { ...load().syncedSettings, [accountId]: base },
      });
    },

    /**
     * Repairs what the app remembers, once, after the version which had one
     * profile for all accounts. That version remembered the account which the
     * profile was synced with first (`linkedAccount`), while the server linked
     * the profile to whichever account signed in last. `setOriginal(account)`
     * makes the server link the profile of the app itself to the first account
     * again; nothing happens when no account is remembered.
     *
     * Returns whether the profile of the app itself belongs to an account now.
     * When the server cannot be told, nothing is changed, so that it is tried
     * again when the app starts.
     */
    async repair({ setOriginal }) {
      const { linkedAccount, syncedSettings, ...rest } = load();
      if (linkedAccount?.id == null) {
        return false;
      }
      const account = {
        id: String(linkedAccount.id),
        name: linkedAccount.name ?? null,
      };
      await setOriginal(account);
      save({
        ...rest,
        activeAccount: account.id,
        ...(syncedSettings == null
          ? {}
          : { syncedSettings: { [account.id]: syncedSettings } }),
      });
      return true;
    },
  };
}

module.exports = { createAccounts };
