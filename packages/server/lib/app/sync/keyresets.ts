import { randomUUID } from "node:crypto";
import { mkdir, readdir, readFile, rename, writeFile } from "node:fs/promises";
import { dirname } from "node:path";
import { injectable } from "@fastr/invert";
import { DataDir } from "@keybr/config";
import { PublicId } from "@keybr/publicid";
import {
  applyKeyResets,
  type KeyResets,
  resetTime,
  type Result,
} from "@keybr/result";
import { UserDataFactory } from "@keybr/result-userdata";

/**
 * When the users removed the statistics of their letters, see `KeyResets`.
 *
 * Removing them changes the lessons: the data of the letter is emptied in
 * every lesson there is (`applyKeyResets()`). The time is remembered for the
 * lessons which were not here when that happened, as those typed on keybr.com
 * before and synced after: they get the same change when they arrive.
 */
@injectable()
export class KeyResetsDatabase {
  constructor(
    readonly dataDir: DataDir,
    readonly userData: UserDataFactory,
  ) {}

  async get(userId: number): Promise<KeyResets> {
    try {
      const value: unknown = JSON.parse(
        await readFile(this.dataDir.userKeyResetsFile(userId), "utf-8"),
      );
      return value != null && typeof value === "object" && !Array.isArray(value)
        ? (value as KeyResets)
        : {};
    } catch (err: any) {
      if (err.code === "ENOENT") {
        return {};
      }
      throw err;
    }
  }

  /**
   * Removes the statistics of a letter of a keyboard layout family from the
   * lessons of the user: the data of the letter is emptied in every lesson
   * there is. The letter has to be learned again.
   */
  async reset(
    userId: number,
    family: string,
    codePoint: number,
  ): Promise<void> {
    const resets = await this.get(userId);
    const since = resetTime();
    // Remembered first: should changing the lessons fail, they are brought in
    // line with it when the server starts.
    await this.#save(userId, {
      ...resets,
      [family]: { ...resets[family], [codePoint]: since },
    });
    await this.applyToLessons(userId, { [family]: { [codePoint]: since } });
  }

  /**
   * Brings the lessons of all users in line with the resets. There is nothing
   * to do once it has been done, as the lessons are changed when a letter is
   * reset: this is for lessons which were not here when that happened.
   */
  async applyStored(): Promise<void> {
    let entries: string[];
    try {
      entries = await readdir(this.#dir(), { recursive: true });
    } catch (err: any) {
      if (err.code === "ENOENT") {
        return;
      }
      throw err;
    }
    for (const entry of entries) {
      const match = /(\d{9})$/.exec(entry);
      if (match != null) {
        const userId = Number(match[1]);
        await this.applyToLessons(userId, await this.get(userId));
      }
    }
  }

  /** Changes the lessons of the user as the resets say, where needed. */
  async applyToLessons(userId: number, resets: KeyResets): Promise<void> {
    const userData = this.userData.load(new PublicId(userId));
    const results: Result[] = [];
    let changed = false;
    for await (const result of userData.read()) {
      const applied = applyKeyResets(result, resets);
      changed ||= applied !== result;
      results.push(applied);
    }
    if (changed) {
      await userData.replace(results);
    }
  }

  async #save(userId: number, resets: KeyResets): Promise<void> {
    const file = this.dataDir.userKeyResetsFile(userId);
    await mkdir(dirname(file), { recursive: true });
    const temp = `${file}.${randomUUID()}`;
    await writeFile(temp, JSON.stringify(resets));
    await rename(temp, file);
  }

  #dir(): string {
    return this.dataDir.dataPath("user_key_resets");
  }
}
