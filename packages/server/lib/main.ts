import cluster, { type ClusterSettings } from "node:cluster";
import { Application } from "@fastr/core";
import { Container } from "@fastr/invert";
import { Manifest } from "@keybr/assets";
import { ConfigModule, Env } from "@keybr/config";
import { createSchema } from "@keybr/database";
import { Logger } from "@keybr/logger";
import { Game } from "@keybr/multiplayer-server";
import Knex from "knex";
import { isDesktop } from "./app/desktop/mode.ts";
import { ApplicationModule, kGame, kMain } from "./app/index.ts";
import { isServerMode } from "./app/online/mode.ts";
import { KeyResetsDatabase } from "./app/sync/keyresets.ts";
import { ServerModule } from "./server/module.ts";
import { Service } from "./server/service.ts";

// Allow Node to bind to port 80 and 443 without sudo:
// sudo setcap cap_net_bind_service=+ep $(which node)

// The desktop app, or a server without a window for use from web browsers.
const standalone = isDesktop() || isServerMode();

initErrorHandlers();
if (cluster.isPrimary) {
  Env.probeFilesSync();
  const container = makeContainer();
  Logger.info("Configuration", {
    dataDir: container.get("dataDir"),
    publicDir: container.get("publicDir"),
    canonicalUrl: container.get("canonicalUrl"),
  });
  process.title = "keybr master process";
  // Standalone: create the database on first run and use a single worker,
  // which also serves multiplayer games, as there is no reverse proxy to send
  // WebSocket connections to another port.
  const start = () => {
    for (let i = 0; i < (standalone ? 1 : 4); i++) {
      fork({ args: ["http"] });
    }
    if (!standalone) {
      fork({ args: ["ws"] });
    }
  };
  if (standalone) {
    const knex = container.get(Knex);
    createSchema(knex)
      .then(() => knex.destroy())
      .then(start, (err) => {
        Logger.error("Cannot create database schema", err);
        process.exit(1);
      });
  } else {
    start();
  }
} else {
  const container = makeContainer();
  const service = container.get(Service);
  switch (process.argv[2]) {
    case "http": {
      process.title = "keybr server worker process";
      const start = () => {
        service.start({
          app: container.get(Application, kMain),
          upgradeApp: standalone
            ? container.get(Application, kGame)
            : undefined,
          port: Env.getPort("SERVER_PORT", 3000),
          host: Env.getString("SERVER_HOST", ""),
        });
        if (standalone) {
          container.get(Game).start();
        }
      };
      // Before the lessons are served: those of users who removed the
      // statistics of letters are brought in line with it. Fast, as there is
      // nothing to change once it has been done.
      container
        .get(KeyResetsDatabase)
        .applyStored()
        .then(start, (err) => {
          Logger.error("Cannot remove the statistics of letters", err);
          start();
        });
      break;
    }
    case "ws":
      process.title = "keybr game server worker process";
      service.start({
        app: container.get(Application, kGame),
        port: Env.getPort("SERVER_PORT_WS", 3001),
        host: Env.getString("SERVER_HOST", ""),
      });
      container.get(Game).start();
      break;
  }
}

function makeContainer() {
  const container = new Container();
  container.load(new ConfigModule());
  container.load(new ApplicationModule());
  container.load(new ServerModule());
  container.get(Manifest); // Sanity check.
  return container;
}

function fork(settings: ClusterSettings) {
  cluster.setupPrimary(settings);
  const worker = cluster.fork({});
  worker.on("online", () => {
    Logger.info("Worker started", { pid: worker.process.pid });
  });
  worker.on("exit", (code, signal) => {
    Logger.info("Worker died, starting a new worker", {
      pid: worker.process.pid,
      code,
      signal,
    });
    fork(settings); // Restart failed worker.
  });
}

function initErrorHandlers() {
  process.on("warning", (warning) => {
    Logger.warn("Warning", warning);
  });
  process.on("multipleResolves", (type, promise, reason) => {
    Logger.error("Multiple resolvers", { type, promise, reason });
    process.exit(1);
  });
  process.on("uncaughtException", (error) => {
    Logger.error("Uncaught exception", error);
    process.exit(1);
  });
  process.on("unhandledRejection", (reason) => {
    Logger.error("Unhandled rejection", reason);
    process.exit(1);
  });
}
