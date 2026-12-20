import { randomUUID } from "node:crypto";
import { mkdir, readFile, rename, writeFile } from "node:fs/promises";
import { dirname } from "node:path";
import { injectable } from "@fastr/invert";
import { DataDir } from "@keybr/config";

/** A story that the user liked, to type it again later. */
export type LikedStory = {
  readonly id: string;
  readonly text: string;
  readonly language: string;
  /** When it was liked, in milliseconds since the epoch. */
  readonly time: number;
};

/** The most liked stories of a user, the oldest ones are dropped. */
export const maxLikedStories = 500;

/** The liked AI stories of the users, newest first. */
@injectable()
export class LikedStoriesDatabase {
  constructor(readonly dataDir: DataDir) {}

  async get(userId: number): Promise<LikedStory[]> {
    try {
      const value = JSON.parse(
        await readFile(this.dataDir.userStoriesFile(userId), "utf-8"),
      );
      return Array.isArray(value) ? value : [];
    } catch (err: any) {
      if (err.code === "ENOENT") {
        return [];
      }
      throw err;
    }
  }

  /** Adds a story, unless it is liked already. */
  async add(
    userId: number,
    { text, language }: { readonly text: string; readonly language: string },
  ): Promise<LikedStory[]> {
    const stories = await this.get(userId);
    if (stories.some((story) => story.text === text)) {
      return stories;
    }
    const story = { id: randomUUID(), text, language, time: Date.now() };
    return await this.#save(
      userId,
      [story, ...stories].slice(0, maxLikedStories),
    );
  }

  async remove(userId: number, id: string): Promise<LikedStory[]> {
    const stories = await this.get(userId);
    return await this.#save(
      userId,
      stories.filter((story) => story.id !== id),
    );
  }

  async #save(userId: number, stories: LikedStory[]): Promise<LikedStory[]> {
    const file = this.dataDir.userStoriesFile(userId);
    await mkdir(dirname(file), { recursive: true });
    const temp = `${file}.${randomUUID()}`;
    await writeFile(temp, JSON.stringify(stories));
    await rename(temp, file);
    return stories;
  }
}
