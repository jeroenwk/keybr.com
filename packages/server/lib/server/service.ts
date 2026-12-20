import { Server, ServerResponse } from "node:http";
import { userInfo } from "node:os";
import { type Application } from "@fastr/core";
import { injectable } from "@fastr/invert";
import { Logger } from "@keybr/logger";
import { WebSocketServer } from "ws";
import { type Closer, createCloser } from "./closer.ts";

const { pid } = process;
const { username } = userInfo();

@injectable({ singleton: true })
export class Service {
  readonly #server: Server;
  readonly #webSocketServer: WebSocketServer;
  readonly #closer: Closer;

  constructor(server: Server, webSocketServer: WebSocketServer) {
    this.#server = server;
    this.#webSocketServer = webSocketServer;
    this.#closer = createCloser(this.#server, this.#webSocketServer);
  }

  /**
   * @param app Handles HTTP requests.
   * @param upgradeApp Handles WebSocket connections, the same app by default.
   */
  start({
    app,
    upgradeApp = app,
    port,
    host,
  }: {
    app: Application;
    upgradeApp?: Application;
    port: number;
    host?: string;
  }) {
    const upgradeCallback = upgradeApp.callback();
    this.#server.on("request", app.callback());
    this.#server.on("upgrade", (req, socket, head) => {
      if (head.length > 0) {
        // Unread head back to the request stream.
        socket.unshift(head);
      }
      const res = new ServerResponse(req);
      res.shouldKeepAlive = false;
      upgradeCallback(req, res);
    });
    // An empty host listens on all network interfaces.
    this.#server.listen(port, host || undefined);
    process.on("SIGINT", () => {
      this.stop();
    });
    process.on("SIGTERM", () => {
      this.stop();
    });
    Logger.info("Server started", { pid, host, port, username });
  }

  stop() {
    const graceful = () => {
      Logger.info("Server stopped gracefully", { pid });
      process.exit(0);
    };

    const forceful = () => {
      Logger.info("Server stopped forcefully", { pid });
      process.exit(0);
    };

    Logger.info("Stopping server...", { pid });

    // Stop accepting new connections.
    this.#closer(false, graceful);

    // There may be open keep-alive connections, force shutdown.
    setTimeout(forceful, 1000);
  }
}
