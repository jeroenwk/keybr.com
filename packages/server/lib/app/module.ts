import { Application } from "@fastr/core";
import {
  type Binder,
  Container,
  inject,
  type Module,
  provides,
} from "@fastr/invert";
import { compress } from "@fastr/middleware-compress";
import { conditional } from "@fastr/middleware-conditional";
import { SessionHandler } from "@fastr/middleware-session";
import { staticFiles } from "@fastr/middleware-static-files";
import { ManifestModule } from "./assets.ts";
import { AuthModule, loadUser } from "./auth/index.ts";
import { cacheControl } from "./cachecontrol.ts";
import { DesktopAccounts } from "./desktop/accounts.ts";
import { ErrorHandler } from "./error/index.ts";
import { MailModule } from "./mail/index.ts";
import { requireSignIn } from "./online/middleware.ts";
import { OnlineSync } from "./online/sync.ts";
import { gameRoutes, mainRoutes } from "./routes.ts";
import { SessionModule } from "./session.ts";

export const kMain = Symbol();
export const kGame = Symbol();

export class ApplicationModule implements Module {
  configure({ load, bind }: Binder) {
    load(new AuthModule());
    load(new MailModule());
    load(new ManifestModule());
    load(new SessionModule());
    // Bound here to have one instance for all requests.
    bind(OnlineSync).toSelf();
    bind(DesktopAccounts).toSelf();
  }

  @provides({ id: Application, name: kMain, singleton: true })
  provideMain(
    container: Container,
    @inject("publicDir") publicDir: string,
  ): Application {
    return new Application(container, { behindProxy: true })
      .use(ErrorHandler)
      .use(conditional())
      .use(compress())
      .use(staticFiles(publicDir, { cacheControl }))
      .use(SessionHandler)
      .use(loadUser(container.get(DesktopAccounts)))
      .use(requireSignIn())
      .use(mainRoutes());
  }

  @provides({ id: Application, name: kGame, singleton: true })
  provideGame(container: Container): Application {
    return new Application(container, { behindProxy: true })
      .use(ErrorHandler)
      .use(SessionHandler)
      .use(loadUser(container.get(DesktopAccounts)))
      .use(requireSignIn())
      .use(gameRoutes());
  }
}
