import { type Context, type Middleware, type Next } from "@fastr/core";
import { ForbiddenError } from "@fastr/errors";
import { Pages } from "@keybr/pages-shared";
import { type AuthState } from "../auth/index.ts";
import { localePattern } from "../page/intl.ts";
import { isServerMode } from "./mode.ts";

const publicPaths = new RegExp(
  `^(?:(?:/${localePattern})?${Pages.account.path}` +
    "|/_/online/sign-in" +
    "|/auth/login/register-email)$",
);

/**
 * In server mode, only the sign in page is accessible to anonymous visitors,
 * because the server can be reachable from the internet.
 */
export function requireSignIn(): Middleware<AuthState> {
  return async (ctx: Context<AuthState>, next: Next): Promise<void> => {
    const { method, path } = ctx.request;
    if (isServerMode() && ctx.state.user == null && !publicPaths.test(path)) {
      if (method === "GET" && !path.startsWith("/_/")) {
        ctx.response.redirect(Pages.account.path);
        return;
      }
      throw new ForbiddenError();
    }
    await next();
  };
}
