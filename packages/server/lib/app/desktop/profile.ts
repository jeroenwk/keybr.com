import { createHash } from "node:crypto";
import { promises as fs } from "node:fs";
import { injectable } from "@fastr/invert";
import { DataDir } from "@keybr/config";
import { User } from "@keybr/database";
import { PublicId } from "@keybr/publicid";
import { keybrProvider } from "./accounts.ts";

export type ImageType = "png" | "jpeg" | "gif" | "webp";

/**
 * The path that serves the picture of a profile (`id` is its public id), with
 * a hash of the content of the picture.
 */
const imagePath = (userId: number, hash: string): string =>
  `/_/desktop/avatar/${new PublicId(userId)}?v=${hash}`;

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

/** The keybr.com account of a profile, as the app tells it. */
export type LinkedAccount = {
  readonly id: string;
  /** The name as keybr.com shows it. */
  readonly name: string | null;
  /** Whether the account has a picture on keybr.com. */
  readonly hasPicture: boolean;
};

/**
 * How a profile is shown when it belongs to a keybr.com account: with the name
 * and the picture of the account (in the header, in the high scores, etc.).
 *
 * The app says which account a profile belongs to (`DesktopAccounts`), and
 * brings the name and the picture here. The server serves the picture with the
 * pages: the app window is kept off the internet, so it cannot load the picture
 * from keybr.com.
 */
@injectable()
export class DesktopProfile {
  constructor(readonly dataDir: DataDir) {}

  /**
   * Gives the profile the name and the picture of its account. `image` is the
   * picture, or null when the app could not download it: the picture the
   * profile had from the same account is kept then. Returns whether the
   * profile changed; a page that is open shows the previous profile until it
   * is reloaded.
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
        imageUrl = imagePath(userId, digest(image));
        if (imageUrl !== before?.imageUrl) {
          await fs.mkdir(this.#pictureDir(userId), { recursive: true });
          await fs.writeFile(this.#pictureFile(userId), image);
        }
      } else if (before?.externalId === account.id && before.imageUrl != null) {
        // The app could not download the picture: keep the one from before.
        imageUrl = (await this.image(userId)) != null ? before.imageUrl : null;
      }
    }
    const { id, name } = account;
    if (imageUrl == null) {
      await fs.rm(this.#pictureFile(userId), { force: true });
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
          provider: keybrProvider,
          ...values,
        });
    } else {
      await User.relatedQuery("externalIds")
        .for(userId)
        .where({ provider: keybrProvider })
        .patch(values);
    }
    return { changed: true };
  }

  /** The picture of the profile, or null if it has none. */
  async image(userId: number): Promise<{
    readonly type: ImageType;
    readonly data: Buffer;
  } | null> {
    let data: Buffer;
    try {
      data = await fs.readFile(this.#pictureFile(userId));
    } catch (err: any) {
      if (err.code === "ENOENT") {
        return null;
      }
      throw err;
    }
    const type = imageType(data);
    return type == null ? null : { type, data };
  }

  /**
   * Gives the profile the picture which the profiles shared before there was
   * one per account, if the profile has no picture of its own.
   */
  async takeLegacyPicture(userId: number): Promise<void> {
    if ((await this.image(userId)) != null) {
      return;
    }
    try {
      await fs.mkdir(this.#pictureDir(userId), { recursive: true });
      await fs.rename(this.#legacyPictureFile(), this.#pictureFile(userId));
    } catch (err: any) {
      if (err.code !== "ENOENT") {
        throw err;
      }
    }
  }

  #pictureDir(userId: number): string {
    return this.dataDir.dataPath("linked_account", String(userId));
  }

  #pictureFile(userId: number): string {
    return this.dataDir.dataPath("linked_account", String(userId), "picture");
  }

  #legacyPictureFile(): string {
    return this.dataDir.dataPath("linked_account", "picture");
  }
}

async function findLink(userId: number) {
  return User.relatedQuery("externalIds")
    .for(userId)
    .where({ provider: keybrProvider })
    .first();
}

function digest(data: Buffer): string {
  return createHash("sha1").update(data).digest("hex").substring(0, 16);
}
