import { randomUUID } from "node:crypto";
import { mkdir, readFile, rename, writeFile } from "node:fs/promises";
import { dirname } from "node:path";
import { injectable } from "@fastr/invert";
import { DataDir } from "@keybr/config";
import { User, UserExternalId } from "@keybr/database";

/** The keybr.com account, linked as an identity of a profile. */
export const keybrProvider = "keybr.com";

/** The profile of the app itself: the one it has before an account signed in. */
const ownEmail = "me@keybr.local";

/** A keybr.com account, as the app tells it. */
export type Account = {
  /** Its id on keybr.com. */
  readonly id: string;
  /** The name as keybr.com shows it; null if it is unknown. */
  readonly name: string | null;
};

/**
 * One profile per keybr.com account, in the desktop app.
 *
 * Every request in the app is signed in as `currentUser()`: the profile of the
 * account which the app signed in with last. Each account has a profile of its
 * own, with its lessons and settings, so that the data of two accounts is never
 * mixed. The first account takes the profile of the app itself, with the
 * lessons typed before it signed in.
 *
 * The app says which account is signed in (`activate`), and does so before it
 * syncs anything with keybr.com. The account is remembered, so that the app
 * shows the same profile when it starts, also when keybr.com cannot be reached.
 */
@injectable({ singleton: true })
export class DesktopAccounts {
  /** The account of the profile which the app shows; undefined until it is read. */
  #active: string | null | undefined;

  constructor(readonly dataDir: DataDir) {}

  /**
   * The account whose profile the app shows; null for the profile of the app
   * itself, which belongs to no account.
   */
  async active(): Promise<string | null> {
    if (this.#active === undefined) {
      let active: string | null = null;
      try {
        const value = JSON.parse(await readFile(this.#file(), "utf-8"));
        if (typeof value?.id === "string") {
          active = value.id;
        }
      } catch (err: any) {
        if (err.code !== "ENOENT") {
          throw err;
        }
      }
      this.#active = active;
    }
    return this.#active;
  }

  /** The profile which the app shows. */
  async currentUser(): Promise<User> {
    const active = await this.active();
    const user = active == null ? null : await findLinked(active);
    return user ?? User.login(ownEmail);
  }

  /**
   * Shows the profile of the account, with the name of the account. An account
   * which is new here gets a profile of its own, empty until the app syncs it
   * with keybr.com; the first account takes the profile of the app itself.
   *
   * Returns whether the app shows another profile than before (`switched`), and
   * whether the profile as it is shown changed (`changed`): a page that is open
   * shows the previous profile until it is reloaded.
   */
  async activate(account: Account): Promise<{
    readonly switched: boolean;
    readonly changed: boolean;
  }> {
    const before = await this.currentUser();
    let user = await findLinked(account.id);
    let renamed: boolean;
    if (user == null) {
      const own = await User.login(ownEmail);
      user = (await isLinked(own))
        ? await User.login(`keybr-${account.id}@keybr.local`)
        : own;
      await link(user, account);
      renamed = true;
    } else {
      renamed = await takeName(user, account);
    }
    await this.#setActive(account.id);
    const switched = user.id !== before.id;
    return { switched, changed: switched || renamed };
  }

  /**
   * Makes the profile of the app itself belong to the account, whatever account
   * it was linked to. For an app which had one profile for all accounts: the
   * app remembers which account that profile was synced with first, and says so
   * here, once, before it activates an account. Does not change the profile
   * which the app shows. Returns the profile.
   */
  async setOriginal(account: Account): Promise<User> {
    // No other profile may keep the account: one account, one profile.
    await UserExternalId.query()
      .where({ provider: keybrProvider, externalId: account.id })
      .delete();
    const own = await User.login(ownEmail);
    await link(own, account);
    return own;
  }

  async #setActive(id: string): Promise<void> {
    const file = this.#file();
    await mkdir(dirname(file), { recursive: true });
    const temp = `${file}.${randomUUID()}`;
    await writeFile(temp, JSON.stringify({ id }));
    await rename(temp, file);
    this.#active = id;
  }

  #file(): string {
    return this.dataDir.dataPath("desktop_account");
  }
}

/** The profile linked to the account, or null if there is none. */
async function findLinked(accountId: string): Promise<User | null> {
  return (
    (await User.query()
      .withGraphFetched("externalIds")
      .withGraphFetched("order")
      .joinRelated("externalIds")
      .where("externalIds.provider", keybrProvider)
      .where("externalIds.externalId", accountId)
      .first()) ?? null
  );
}

/** Links the profile to the account, replacing the account it was linked to. */
async function link(user: User, account: Account): Promise<void> {
  const values = {
    provider: keybrProvider,
    externalId: account.id,
    name: account.name,
  };
  if (await isLinked(user)) {
    await User.relatedQuery("externalIds")
      .for(user.id!)
      .where({ provider: keybrProvider })
      .patch(values);
  } else {
    await User.relatedQuery("externalIds").for(user.id!).insert(values);
  }
}

/** Gives the profile the name of its account, if that is known and changed. */
async function takeName(user: User, account: Account): Promise<boolean> {
  const { name } = user.externalIds!.find(
    ({ provider }) => provider === keybrProvider,
  )!;
  if (account.name == null || account.name === name) {
    return false;
  }
  await User.relatedQuery("externalIds")
    .for(user.id!)
    .patch({ name: account.name });
  return true;
}

async function isLinked(user: User): Promise<boolean> {
  return (
    user.externalIds?.some(({ provider }) => provider === keybrProvider) ??
    false
  );
}
