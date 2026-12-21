import { body, controller, http, pathParam } from "@fastr/controller";
import { Context } from "@fastr/core";
import { BadRequestError, NotFoundError } from "@fastr/errors";
import { injectable } from "@fastr/invert";
import { type RouterState } from "@fastr/middleware-router";
import { PublicId } from "@keybr/publicid";
import { z } from "zod";
import { type AuthState } from "../auth/index.ts";
import { zod } from "../auth/zod.ts";
import { DesktopAccounts } from "./accounts.ts";
import { isDesktop, requireDesktopApp } from "./mode.ts";
import { DesktopProfile, type ImageType, imageType } from "./profile.ts";

const TAccount = z.object({
  id: z.string().regex(/^[a-zA-Z0-9]{1,32}$/),
  name: z.string().min(1).max(64).nullable(),
});
type TAccount = z.infer<typeof TAccount>;
const PAccount = zod(TAccount);

const TProfile = z.object({
  id: z.string().min(1).max(32),
  name: z.string().min(1).max(64).nullable(),
  hasPicture: z.boolean(),
  // The picture, base64 encoded; null when the app could not download it.
  image: z.string().min(1).nullable(),
});
type TProfile = z.infer<typeof TProfile>;
const PProfile = zod(TProfile);

const contentTypes: Record<ImageType, string> = {
  png: "image/png",
  jpeg: "image/jpeg",
  gif: "image/gif",
  webp: "image/webp",
};

/** The profile which a picture is of, from its public id. */
const pPictureOwner = (ctx: Context<RouterState>, value: string): number => {
  const publicId = PublicId.parse(value);
  if (publicId != null && !publicId.example) {
    return publicId.id;
  }
  throw new NotFoundError();
};

type State = RouterState & AuthState;

/**
 * Desktop app only: one profile per keybr.com account (see `DesktopAccounts`).
 * Only the app itself says which account is signed in; a profile is shown with
 * the name and the picture of its account, and the picture is for everyone who
 * uses this keybr, as it is part of the pages.
 */
@injectable()
@controller()
export class Controller {
  constructor(
    readonly accounts: DesktopAccounts,
    readonly profile: DesktopProfile,
  ) {}

  /** Shows the profile of the signed-in account. Returns `{ changed }`. */
  @http.PUT("/_/desktop/account")
  async putAccount(
    ctx: Context<State>,
    @body.json(PAccount, { maxLength: 4096 }) account: TAccount,
  ) {
    requireDesktopApp(ctx);
    ctx.response.body = await this.accounts.activate(account);
  }

  /**
   * The profile of the app itself belongs to this account. Said once by an app
   * which had one profile for all accounts, before it activates an account.
   */
  @http.PUT("/_/desktop/account/original")
  async putOriginalAccount(
    ctx: Context<State>,
    @body.json(PAccount, { maxLength: 4096 }) account: TAccount,
  ) {
    requireDesktopApp(ctx);
    const user = await this.accounts.setOriginal(account);
    await this.profile.takeLegacyPicture(user.id!);
    ctx.response.status = 204;
  }

  @http.PUT("/_/desktop/profile")
  async putProfile(
    ctx: Context<State>,
    @body.json(PProfile, { maxLength: 4 * 1048576 })
    { id, name, hasPicture, image }: TProfile,
  ) {
    requireDesktopApp(ctx);
    const { id: userId } = ctx.state.requireUser();
    const picture = image == null ? null : Buffer.from(image, "base64");
    if (picture != null && imageType(picture) == null) {
      throw new BadRequestError("Not a PNG, JPEG, GIF or WebP image.");
    }
    ctx.response.body = await this.profile.set(
      userId!,
      { id, name, hasPicture },
      picture,
    );
  }

  /** The picture of a profile; `id` is its public id. */
  @http.GET("/_/desktop/avatar/{id:[a-zA-Z0-9]+}")
  async getAvatar(
    ctx: Context<RouterState>,
    @pathParam("id", pPictureOwner) userId: number,
  ) {
    if (!isDesktop()) {
      throw new NotFoundError();
    }
    const image = await this.profile.image(userId);
    if (image == null) {
      throw new NotFoundError();
    }
    // The address changes with the picture (`imageUrl` has a hash of it).
    ctx.response.headers.set(
      "Cache-Control",
      "public, max-age=31536000, immutable",
    );
    ctx.response.headers.set("X-Content-Type-Options", "nosniff");
    ctx.response.type = contentTypes[image.type];
    ctx.response.body = image.data;
    ctx.state.compress = false;
  }
}
