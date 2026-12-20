import { randomUUID } from "node:crypto";
import { mkdir, readFile, rename, rm, writeFile } from "node:fs/promises";
import { dirname } from "node:path";
import { injectable } from "@fastr/invert";
import { DataDir } from "@keybr/config";

export type ApiKeys = { readonly [server: string]: string };

/**
 * The API keys of the users, by AI server.
 *
 * Not a part of the settings, because those are sent to the web browser.
 */
@injectable()
export class ApiKeysDatabase {
  constructor(readonly dataDir: DataDir) {}

  async get(userId: number): Promise<ApiKeys> {
    try {
      return JSON.parse(
        await readFile(this.dataDir.userKeysFile(userId), "utf-8"),
      );
    } catch (err: any) {
      if (err.code === "ENOENT") {
        return {};
      }
      throw err;
    }
  }

  async set(userId: number, server: string, key: string | null): Promise<void> {
    const keys: Record<string, string> = { ...(await this.get(userId)) };
    if (key != null) {
      keys[server] = key;
    } else {
      delete keys[server];
    }
    const file = this.dataDir.userKeysFile(userId);
    if (Object.keys(keys).length === 0) {
      await rm(file, { force: true });
      return;
    }
    await mkdir(dirname(file), { recursive: true, mode: 0o700 });
    const temp = `${file}.${randomUUID()}`;
    await writeFile(temp, JSON.stringify(keys), { mode: 0o600 });
    await rename(temp, file);
  }
}
