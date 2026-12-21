import { join } from "node:path";
import { inject, injectable } from "@fastr/invert";

@injectable()
export class DataDir {
  constructor(@inject("dataDir") readonly dataDir: string) {}

  dataPath(...parts: readonly string[]): string {
    return join(this.dataDir, ...parts);
  }

  /**
   * Returns the full path to a user settings file for the given user id.
   */
  userSettingsFile(userId: number): string {
    const s = String(userId).padStart(9, "0");
    return this.dataPath(
      "user_settings", //
      s.substring(0, 3),
      s.substring(3, 6),
      s,
    );
  }

  /**
   * Returns the full path to a file with the API keys of the given user id.
   */
  userKeysFile(userId: number): string {
    const s = String(userId).padStart(9, "0");
    return this.dataPath(
      "user_keys", //
      s.substring(0, 3),
      s.substring(3, 6),
      s,
    );
  }

  /**
   * Returns the full path to a file with the liked AI stories of the given
   * user id.
   */
  userStoriesFile(userId: number): string {
    const s = String(userId).padStart(9, "0");
    return this.dataPath(
      "user_stories", //
      s.substring(0, 3),
      s.substring(3, 6),
      s,
    );
  }

  /**
   * Returns the full path to a file with the resets of the letter statistics
   * of the given user id.
   */
  userKeyResetsFile(userId: number): string {
    const s = String(userId).padStart(9, "0");
    return this.dataPath(
      "user_key_resets", //
      s.substring(0, 3),
      s.substring(3, 6),
      s,
    );
  }

  /**
   * Returns the full path to a user stats file for the given user id.
   */
  userStatsFile(userId: number): string {
    const s = String(userId).padStart(9, "0");
    return this.dataPath(
      "user_stats", //
      s.substring(0, 3),
      s.substring(3, 6),
      s,
    );
  }
}
