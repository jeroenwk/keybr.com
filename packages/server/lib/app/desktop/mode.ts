import { type Context } from "@fastr/core";
import { ForbiddenError, NotFoundError } from "@fastr/errors";

/**
 * Whether the server runs inside the keybr desktop app.
 */
export function isDesktop(): boolean {
  return process.env.KEYBR_DESKTOP === "1";
}

/**
 * Whether the request comes from this computer. Uses the socket address, not
 * proxy headers such as `X-Forwarded-For`, which the client can forge.
 */
export function isLocalRequest(ctx: Context): boolean {
  const address = ctx.request.req.socket.remoteAddress ?? "";
  return (
    address === "::1" ||
    address.startsWith("127.") ||
    address.startsWith("::ffff:127.")
  );
}

/**
 * Desktop app shared on the local network, and this request comes from
 * another computer. Such visitors use the app's account, but only the app
 * itself manages the link with keybr.com.
 */
export function isSharedVisitor(ctx: Context): boolean {
  return isDesktop() && !isLocalRequest(ctx);
}

/**
 * Lets only the desktop app itself use a request: not other computers on the
 * local network when the app is shared, and nobody outside of the desktop app
 * (there the path does not exist).
 */
export function requireDesktopApp(ctx: Context): void {
  if (!isDesktop()) {
    throw new NotFoundError();
  }
  if (!isLocalRequest(ctx)) {
    throw new ForbiddenError();
  }
}
