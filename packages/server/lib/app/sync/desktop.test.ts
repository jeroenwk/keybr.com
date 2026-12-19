import { test } from "node:test";
import { Application } from "@fastr/core";
import { User } from "@keybr/database";
import { PublicId } from "@keybr/publicid";
import { ResultFaker } from "@keybr/result";
import { fileChunk, fileHeader, parseFile } from "@keybr/result-io";
import { UserDataFactory } from "@keybr/result-userdata";
import { deepEqual, equal, isNotNull } from "rich-assert";
import { kMain } from "../module.ts";
import { TestContext } from "../test/context.ts";
import { startApp } from "../test/request.ts";

const now = new Date("2001-02-03T04:05:06Z");

const context = new TestContext();

function withDesktopMode(enabled: boolean): () => void {
  const saved = process.env.KEYBR_DESKTOP;
  if (enabled) {
    process.env.KEYBR_DESKTOP = "1";
  } else {
    delete process.env.KEYBR_DESKTOP;
  }
  return () => {
    if (saved === undefined) {
      delete process.env.KEYBR_DESKTOP;
    } else {
      process.env.KEYBR_DESKTOP = saved;
    }
  };
}

function toFile(results: Parameters<typeof fileChunk>[0]): Buffer {
  return Buffer.concat([fileHeader(), fileChunk(results)]);
}

async function localUserData() {
  const user = await User.findByEmail("me@keybr.local");
  isNotNull(user);
  const userData = context.get(UserDataFactory).load(new PublicId(user.id!));
  return userData;
}

test("import endpoint does not exist outside of the desktop app", async (ctx) => {
  ctx.after(withDesktopMode(false));
  ctx.mock.timers.enable({ apis: ["Date"], now });

  const request = startApp(context.get(Application, kMain));
  const faker = new ResultFaker({ timeStamp: now.getTime() });

  const response = await request
    .POST("/_/desktop/import")
    .type("application/octet-stream")
    .send(toFile([faker.nextResult()]));

  equal(response.status, 404);
});

test("desktop app signs in the local user automatically", async (ctx) => {
  ctx.after(withDesktopMode(true));
  ctx.mock.timers.enable({ apis: ["Date"], now });

  const request = startApp(context.get(Application, kMain));

  // No session, but the data of the local user is served.
  const response = await request.GET("/_/sync/data").send();

  equal(response.status, 200);
  isNotNull(await User.findByEmail("me@keybr.local"));
});

test("import merges data and skips duplicates", async (ctx) => {
  ctx.after(withDesktopMode(true));
  ctx.mock.timers.enable({ apis: ["Date"], now });

  const request = startApp(context.get(Application, kMain));
  await request.GET("/_/sync/data").send(); // Creates the local user.
  const userData = await localUserData();
  await userData.delete();

  const faker = new ResultFaker({ timeStamp: now.getTime() });
  const r1 = faker.nextResult();
  const r2 = faker.nextResult();
  const r3 = faker.nextResult();
  const invalid = faker.nextResult({ length: 0, time: 0 });

  // A lesson that was already typed in the app.
  await userData.append([r1]);

  // First import: r1 exists, invalid is dropped.
  const response1 = await request
    .POST("/_/desktop/import")
    .type("application/octet-stream")
    .send(toFile([r1, r2, invalid]));
  equal(response1.status, 200);
  deepEqual(await response1.body.json(), {
    received: 3,
    imported: 1,
    skipped: 2,
  });

  // Second import: only r3 is new.
  const response2 = await request
    .POST("/_/desktop/import")
    .type("application/octet-stream")
    .send(toFile([r1, r2, r3]));
  equal(response2.status, 200);
  deepEqual(await response2.body.json(), {
    received: 3,
    imported: 1,
    skipped: 2,
  });

  // The local data now has each lesson exactly once.
  const stored = [];
  for await (const result of userData.read()) {
    stored.push(result.timeStamp);
  }
  deepEqual(stored, [r1.timeStamp, r2.timeStamp, r3.timeStamp]);
});

test("import rejects garbage", async (ctx) => {
  ctx.after(withDesktopMode(true));
  ctx.mock.timers.enable({ apis: ["Date"], now });

  const request = startApp(context.get(Application, kMain));

  const response = await request
    .POST("/_/desktop/import")
    .type("application/octet-stream")
    .send(Buffer.from("garbage"));

  equal(response.status, 400);
});

test("imported file round-trips through the export endpoint", async (ctx) => {
  ctx.after(withDesktopMode(true));
  ctx.mock.timers.enable({ apis: ["Date"], now });

  const request = startApp(context.get(Application, kMain));
  await request.GET("/_/sync/data").send();
  await (await localUserData()).delete();

  const faker = new ResultFaker({ timeStamp: now.getTime() });
  const results = [faker.nextResult(), faker.nextResult()];
  await request
    .POST("/_/desktop/import")
    .type("application/octet-stream")
    .send(toFile(results));

  const response = await request.GET("/_/sync/data").send();
  const exported = [...parseFile(new Uint8Array(await response.body.buffer()))];
  deepEqual(
    exported.map((r) => r.timeStamp),
    results.map((r) => r.timeStamp),
  );
});
