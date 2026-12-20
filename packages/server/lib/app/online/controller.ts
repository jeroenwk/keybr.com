import { body, controller, http } from "@fastr/controller";
import { Context } from "@fastr/core";
import { ApplicationError, NotFoundError } from "@fastr/errors";
import { injectable } from "@fastr/invert";
import { type RouterState } from "@fastr/middleware-router";
import { type SessionState } from "@fastr/middleware-session";
import { User } from "@keybr/database";
import { Logger } from "@keybr/logger";
import { Settings } from "@keybr/settings";
import { SettingsDatabase } from "@keybr/settings-database";
import { z } from "zod";
import { type AuthState } from "../auth/index.ts";
import { zod } from "../auth/zod.ts";
import {
  fetchSettings,
  fetchUser,
  OnlineSessionError,
  openLoginLink,
  parseLoginLink,
  signOut,
} from "./client.ts";
import { Limiter } from "./limiter.ts";
import { isServerMode } from "./mode.ts";
import { OnlineSync } from "./sync.ts";

const TSignIn = z.object({ link: z.string().min(1).max(512) });
type TSignIn = z.infer<typeof TSignIn>;
const PSignIn = zod(TSignIn, () => {
  throw new ApplicationError("Invalid login link");
});

type State = RouterState & SessionState & AuthState;

const limiter = new Limiter(20);

/** Server mode only: signing in with a keybr.com account. */
@injectable()
@controller()
export class Controller {
  constructor(
    readonly sync: OnlineSync,
    readonly settings: SettingsDatabase,
  ) {}

  @http.POST("/_/online/sign-in")
  async signIn(
    ctx: Context<State>,
    @body.json(PSignIn, { maxLength: 4096 }) { link }: TSignIn,
  ) {
    expectServerMode();
    limiter.check(ctx);
    const token = parseLoginLink(link);
    if (token == null) {
      throw new ApplicationError(
        "This is not a keybr.com login link. " +
          "It looks like https://www.keybr.com/login/…",
      );
    }
    let cookie, onlineUser;
    try {
      cookie = await openLoginLink(token);
      onlineUser = cookie && (await fetchUser(cookie));
    } catch (err: any) {
      Logger.warn("Cannot sign in to keybr.com: %s", err.message);
      throw new ApplicationError("keybr.com cannot be reached, try again");
    }
    if (!cookie || !onlineUser) {
      throw new ApplicationError(
        "This login link is invalid or expired, request a new one",
      );
    }
    const user = await User.login(onlineUser.email);
    const userId = user.id!;
    try {
      if ((await this.settings.get(userId)) == null) {
        const settings = await fetchSettings(cookie);
        if (settings != null) {
          await this.settings.set(userId, new Settings(settings as any));
        }
      }
      await this.sync.sync(userId, cookie);
    } catch (err: any) {
      // Signed in anyway, the sync is retried later.
      Logger.warn("Cannot sync with keybr.com: %s", err.message);
    }
    ctx.state.session.destroy();
    ctx.state.session.start();
    ctx.state.session.set("userId", userId);
    ctx.state.session.set("onlineCookie", cookie);
    ctx.response.body = {};
  }

  @http.POST("/_/online/sync")
  async syncNow(ctx: Context<State>) {
    expectServerMode();
    const { id } = ctx.state.requireUser();
    const cookie = ctx.state.session.get("onlineCookie");
    try {
      if (cookie == null) {
        throw new OnlineSessionError();
      }
      ctx.response.body = await this.sync.sync(id!, cookie);
    } catch (err: any) {
      if (err instanceof OnlineSessionError) {
        throw new ApplicationError(
          "Your keybr.com session has expired. Sign out, then sign in again " +
            "with a new login link. Your lessons are safe.",
        );
      }
      Logger.warn("Cannot sync with keybr.com: %s", err.message);
      throw new ApplicationError("keybr.com cannot be reached, try again");
    }
  }

  @http.POST("/_/online/sign-out")
  async signOut(ctx: Context<State>) {
    expectServerMode();
    const { id } = ctx.state.requireUser();
    const cookie = ctx.state.session.get("onlineCookie");
    if (cookie != null) {
      await this.sync.flush(id!); // Send the last lessons first.
      await signOut(cookie).catch(() => {});
    }
    ctx.state.session.destroy();
    ctx.response.status = 204;
  }
}

function expectServerMode(): void {
  if (!isServerMode()) {
    throw new NotFoundError();
  }
}
