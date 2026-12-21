import { randomUUID } from "node:crypto";
import { mkdir, readFile, rename, rm, writeFile } from "node:fs/promises";
import { dirname } from "node:path";
import { injectable } from "@fastr/invert";
import { DataDir } from "@keybr/config";
import { type KeyResets } from "@keybr/result";

/**
 * When the users reset the statistics of their letters, see `KeyResets`. The
 * lessons themselves never change: they only count for a letter from the time
 * of its reset on.
 */
@injectable()
export class KeyResetsDatabase {
  constructor(readonly dataDir: DataDir) {}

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
   * Resets the statistics of a letter of a keyboard layout family: lessons
   * typed before now no longer count for it. Returns all the resets.
   */
  async reset(
    userId: number,
    family: string,
    codePoint: number,
  ): Promise<KeyResets> {
    const resets = await this.get(userId);
    return await this.#save(userId, {
      ...resets,
      [family]: { ...resets[family], [codePoint]: Date.now() },
    });
  }

  async clear(userId: number): Promise<void> {
    await rm(this.dataDir.userKeyResetsFile(userId), { force: true });
  }

  async #save(userId: number, resets: KeyResets): Promise<KeyResets> {
    const file = this.dataDir.userKeyResetsFile(userId);
    await mkdir(dirname(file), { recursive: true });
    const temp = `${file}.${randomUUID()}`;
    await writeFile(temp, JSON.stringify(resets));
    await rename(temp, file);
    return resets;
  }
}
