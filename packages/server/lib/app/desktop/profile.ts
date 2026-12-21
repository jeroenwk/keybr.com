import { createHash } from "node:crypto";
import { promises as fs } from "node:fs";
import { injectable } from "@fastr/invert";
import { DataDir } from "@keybr/config";
import { User } from "@keybr/database";

export type ImageType = "png" | "jpeg" | "gif" | "webp";

/** The keybr.com account, linked as an identity of the local account. */
const provider = "keybr.com";

/** The path that serves the picture, with a hash of its content. */
const imagePath = (hash: string): string => `/_/desktop/avatar?v=${hash}`;

/** The type of an image, told by its first bytes; null if it is none of these. */
export function imageType(data: Buffer): ImageType | null {
  const starts = (hex: string, offset = 0): boolean =>
    data
      .subarray(offset, offset + hex.length / 2)
      .equals(Buffer.from(hex, "hex"));
  if (starts("89504e470d0a1a0a")) {
    return "png";
  }
  if (starts("ffd8ff")) {
    return "jpeg";
  }
  if (starts("47494638")) {
    return "gif";
  }
  if (starts("52494646") && starts("57454250", 8)) {
    return "webp";
  }
  return null;
}

/** The keybr.com account that the app is signed in to. */
export type LinkedAccount = {
  readonly id: string;
  /** The name as keybr.com shows it. */
  readonly name: string | null;
  /** Whether the account has a picture on keybr.com. */
  readonly hasPicture: boolean;
};

/**
 * The profile of the local account as the app shows it: its own, or that of
 * the keybr.com account that the app is signed in to (the name and the picture
 * in the header, in the high scores, etc.).
 *
 * The app links and unlinks the account (see desktop/online.cjs). It also
 * brings the picture, and the server serves it with the pages: the app window
 * is kept off the internet, so it cannot load the picture from keybr.com.
 */
@injectable()
export class DesktopProfile {
  constructor(readonly dataDir: DataDir) {}

  /**
   * Links the account. `image` is its picture, or null when the app could not
   * download it: the picture of the account linked before is kept then.
   * Returns whether the profile changed; a page that is open shows the
   * previous profile until it is reloaded.
   */
  async set(
    userId: number,
    account: LinkedAccount,
    image: Buffer | null,
  ): Promise<{ readonly changed: boolean }> {
    const before = await findLink(userId);
    let imageUrl: string | null = null;
    if (account.hasPicture) {
      if (image != null) {
        imageUrl = imagePath(digest(image));
        if (imageUrl !== before?.imageUrl) {
          await fs.mkdir(this.#pictureDir(), { recursive: true });
          await fs.writeFile(this.#pictureFile(), image);
        }
      } else if (before?.externalId === account.id && before.imageUrl != null) {
        // The app could not download the picture: keep the one from before.
        imageUrl = (await this.image()) != null ? before.imageUrl : null;
      }
    }
    const { id, name } = account;
    if (imageUrl == null) {
      await fs.rm(this.#pictureFile(), { force: true });
    }
    if (
      before?.externalId === id &&
      before.name === name &&
      before.imageUrl === imageUrl
    ) {
      return { changed: false };
    }
    const values = { externalId: id, name, imageUrl };
    if (before == null) {
      await User.relatedQuery("externalIds")
        .for(userId)
        .insert({
          provider,
          ...values,
        });
    } else {
      await User.relatedQuery("externalIds")
        .for(userId)
        .where({ provider })
        .patch(values);
    }
    return { changed: true };
  }

  /** Unlinks the account. Returns whether the profile changed. */
  async clear(userId: number): Promise<{ readonly changed: boolean }> {
    const deleted = await User.relatedQuery("externalIds")
      .for(userId)
      .where({ provider })
      .delete();
    await fs.rm(this.#pictureFile(), { force: true });
    return { changed: deleted > 0 };
  }

  /** The picture, or null if there is none. */
  async image(): Promise<{
    readonly type: ImageType;
    readonly data: Buffer;
  } | null> {
    let data: Buffer;
    try {
      data = await fs.readFile(this.#pictureFile());
    } catch (err: any) {
      if (err.code === "ENOENT") {
        return null;
      }
      throw err;
    }
    const type = imageType(data);
    return type == null ? null : { type, data };
  }

  #pictureDir(): string {
    return this.dataDir.dataPath("linked_account");
  }

  #pictureFile(): string {
    return this.dataDir.dataPath("linked_account", "picture");
  }
}

async function findLink(userId: number) {
  return User.relatedQuery("externalIds")
    .for(userId)
    .where({ provider })
    .first();
}

function digest(data: Buffer): string {
  return createHash("sha1").update(data).digest("hex").substring(0, 16);
}
