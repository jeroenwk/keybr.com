import { type Context, type Middleware, type Next } from "@fastr/core";
import { ForbiddenError } from "@fastr/errors";
import { randomString, type SessionState } from "@fastr/middleware-session";
import { User } from "@keybr/database";
import { type DesktopAccounts } from "../desktop/accounts.ts";
import { isDesktop } from "../desktop/mode.ts";
import { type AuthState } from "./types.ts";

export function loadUser(
  accounts: DesktopAccounts,
): Middleware<SessionState & AuthState> {
  return async (
    ctx: Context<SessionState & AuthState>,
    next: Next,
  ): Promise<void> => {
    const { state } = ctx;
    Object.assign(state, await makeAuthState(state, accounts));
    await next();
  };
}

async function makeAuthState(
  state: SessionState & AuthState,
  accounts: DesktopAccounts,
): Promise<AuthState> {
  const { session } = state;
  const sessionId = session.id ?? randomString(10);
  let user: User | null = null;
  if (isDesktop()) {
    // Desktop app: everyone is signed in, also other computers on the local
    // network when the app is shared, and always as the profile which the app
    // shows (see DesktopAccounts), whatever the session says.
    user = await accounts.currentUser();
  } else {
    const userId = session.get("userId");
    if (userId != null) {
      user = await User.findById(userId);
    }
  }
  const publicUser = User.toPublicUser(user, sessionId);
  return {
    sessionId,
    user,
    publicUser,
    requireUser: () => {
      if (user == null) {
        throw new ForbiddenError();
      } else {
        return user;
      }
    },
  };
}
