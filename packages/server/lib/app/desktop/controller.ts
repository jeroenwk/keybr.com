import { body, controller, http } from "@fastr/controller";
import { Context } from "@fastr/core";
import { BadRequestError, NotFoundError } from "@fastr/errors";
import { injectable } from "@fastr/invert";
import { type RouterState } from "@fastr/middleware-router";
import { z } from "zod";
import { type AuthState } from "../auth/index.ts";
import { zod } from "../auth/zod.ts";
import { isDesktop, requireDesktopApp } from "./mode.ts";
import { DesktopProfile, type ImageType, imageType } from "./profile.ts";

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

type State = RouterState & AuthState;

/**
 * Desktop app only: the profile of the local account, as the app shows it (its
 * name and picture in the header), is that of the keybr.com account which the
 * app is signed in to. Only the app itself links and unlinks the account; the
 * picture is for everyone who uses this keybr, as it is part of the pages.
 */
@injectable()
@controller()
export class Controller {
  constructor(readonly profile: DesktopProfile) {}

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

  @http.DELETE("/_/desktop/profile")
  async deleteProfile(ctx: Context<State>) {
    requireDesktopApp(ctx);
    const { id } = ctx.state.requireUser();
    ctx.response.body = await this.profile.clear(id!);
  }

  @http.GET("/_/desktop/avatar")
  async getAvatar(ctx: Context) {
    if (!isDesktop()) {
      throw new NotFoundError();
    }
    const image = await this.profile.image();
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
