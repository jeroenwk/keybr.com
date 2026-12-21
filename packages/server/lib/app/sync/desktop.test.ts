import { test } from "node:test";
import { Application } from "@fastr/core";
import { User } from "@keybr/database";
import { Layout } from "@keybr/keyboard";
import { PublicId } from "@keybr/publicid";
import { type Result, ResultFaker } from "@keybr/result";
import { fileChunk, fileHeader, parseMessage } from "@keybr/result-io";
import { UserDataFactory } from "@keybr/result-userdata";
import { deepEqual, equal, isNotNull } from "rich-assert";
import { kMain } from "../module.ts";
import { TestContext } from "../test/context.ts";
import { withDesktopMode } from "../test/desktop.ts";
import { startApp } from "../test/request.ts";

const now = new Date("2001-02-03T04:05:06Z");

const context = new TestContext();

type SyncResponse = {
  readonly received: number;
  readonly imported: number;
  readonly skipped: number;
  readonly upload: {
    readonly count: number;
    readonly batches: { readonly count: number; readonly data: string }[];
  };
};

/** The online data, as served by `GET /_/sync/data`. */
function toFile(results: readonly Result[]): Buffer {
  if (results.length === 0) {
    return Buffer.alloc(0);
  }
  return Buffer.concat([fileHeader(), fileChunk(results)]);
}

/** The lessons that the app would upload to keybr.com. */
function uploaded(body: SyncResponse): number[] {
  const timeStamps: number[] = [];
  for (const batch of body.upload.batches) {
    for (const result of parseMessage(Buffer.from(batch.data, "base64"))) {
      timeStamps.push(result.timeStamp);
    }
  }
  return timeStamps;
}

async function setup() {
  const request = startApp(context.get(Application, kMain));
  await request.GET("/_/sync/data").send(); // Creates the local user.
  const user = await User.findByEmail("me@keybr.local");
  isNotNull(user);
  const userData = context.get(UserDataFactory).load(new PublicId(user.id!));
  await userData.delete();
  const sync = async (online: readonly Result[]) => {
    const response = await request
      .POST("/_/desktop/sync")
      .type("application/octet-stream")
      .send(toFile(online));
    equal(response.status, 200);
    return (await response.body.json()) as SyncResponse;
  };
  const stored = async () => {
    const timeStamps: number[] = [];
    for await (const result of userData.read()) {
      timeStamps.push(result.timeStamp);
    }
    return timeStamps;
  };
  return { request, userData, sync, stored };
}

test("sync endpoint does not exist outside of the desktop app", async (ctx) => {
  ctx.after(withDesktopMode(false));
  ctx.mock.timers.enable({ apis: ["Date"], now });

  const request = startApp(context.get(Application, kMain));
  const faker = new ResultFaker({ timeStamp: now.getTime() });

  const response = await request
    .POST("/_/desktop/sync")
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

test("first sync: import the online history into an empty app", async (ctx) => {
  ctx.after(withDesktopMode(true));
  ctx.mock.timers.enable({ apis: ["Date"], now });

  const { sync, stored } = await setup();
  const faker = new ResultFaker({ timeStamp: now.getTime() });
  const o1 = faker.nextResult();
  const o2 = faker.nextResult();
  const invalid = faker.nextResult({ length: 0, time: 0 });

  const body = await sync([o1, o2, invalid]);

  equal(body.received, 3);
  equal(body.imported, 2);
  equal(body.skipped, 1);
  equal(body.upload.count, 0);
  deepEqual(body.upload.batches, []);
  deepEqual(await stored(), [o1.timeStamp, o2.timeStamp]);
});

test("lessons typed offline in the app are uploaded", async (ctx) => {
  ctx.after(withDesktopMode(true));
  ctx.mock.timers.enable({ apis: ["Date"], now });

  const { userData, sync, stored } = await setup();
  const faker = new ResultFaker({ timeStamp: now.getTime() });
  const shared = faker.nextResult();
  const offline1 = faker.nextResult();
  const offline2 = faker.nextResult();
  await userData.append([shared, offline1, offline2]);

  const body = await sync([shared]);

  equal(body.imported, 0);
  equal(body.upload.count, 2);
  deepEqual(uploaded(body), [offline1.timeStamp, offline2.timeStamp]);
  deepEqual(await stored(), [
    shared.timeStamp,
    offline1.timeStamp,
    offline2.timeStamp,
  ]);
});

test("newer online lessons and offline lessons are merged both ways", async (ctx) => {
  ctx.after(withDesktopMode(true));
  ctx.mock.timers.enable({ apis: ["Date"], now });

  const { userData, sync, stored } = await setup();
  const faker = new ResultFaker({ timeStamp: now.getTime() });
  const shared = faker.nextResult();
  const offline = faker.nextResult();
  const onlineNewer = faker.nextResult(); // Typed on the website later.
  await userData.append([shared, offline]);

  const body = await sync([shared, onlineNewer]);

  equal(body.imported, 1);
  deepEqual(uploaded(body), [offline.timeStamp]);
  deepEqual(await stored(), [
    shared.timeStamp,
    offline.timeStamp,
    onlineNewer.timeStamp,
  ]);
});

test("sync is idempotent after the upload", async (ctx) => {
  ctx.after(withDesktopMode(true));
  ctx.mock.timers.enable({ apis: ["Date"], now });

  const { userData, sync } = await setup();
  const faker = new ResultFaker({ timeStamp: now.getTime() });
  const shared = faker.nextResult();
  const offline = faker.nextResult();
  await userData.append([shared, offline]);

  const first = await sync([shared]);
  equal(first.upload.count, 1);

  // keybr.com now has both lessons: nothing left to do in either direction.
  const second = await sync([shared, offline]);
  equal(second.imported, 0);
  equal(second.upload.count, 0);
});

test("uploads are split into batches", async (ctx) => {
  ctx.after(withDesktopMode(true));
  ctx.mock.timers.enable({ apis: ["Date"], now });

  const { userData, sync } = await setup();
  const faker = new ResultFaker({ timeStamp: now.getTime() });
  const offline = [];
  for (let i = 0; i < 1201; i++) {
    offline.push(faker.nextResult());
  }
  await userData.append(offline);

  const body = await sync([]);

  equal(body.upload.count, 1201);
  equal(body.upload.batches.length, 3);
  equal(uploaded(body).length, 1201);
  deepEqual(
    body.upload.batches.map((batch) => batch.count),
    [500, 500, 201],
  );
  for (const batch of body.upload.batches) {
    equal(Buffer.from(batch.data, "base64").length < 1048576, true);
  }
});

test("sync rejects garbage", async (ctx) => {
  ctx.after(withDesktopMode(true));
  ctx.mock.timers.enable({ apis: ["Date"], now });

  const request = startApp(context.get(Application, kMain));

  const response = await request
    .POST("/_/desktop/sync")
    .type("application/octet-stream")
    .send(Buffer.from("garbage"));

  equal(response.status, 400);
});

test("a lesson from keybr.com typed before the statistics of a letter were removed loses the data of the letter", async (ctx) => {
  ctx.after(withDesktopMode(true));
  ctx.mock.timers.enable({ apis: ["Date"], now });

  const { request, userData, sync } = await setup();
  const A = /* "a" */ 0x0061;
  const B = /* "b" */ 0x0062;
  // Lessons of the three letters: each with 10 hits, no miss, in 200 ms.
  const faker = new ResultFaker({
    layout: Layout.EN_US,
    letters: [{ codePoint: A }, { codePoint: B }, { codePoint: 0x0063 }] as any,
  });
  const lesson = (timeStamp: number) => faker.nextResult({ timeStamp });

  const typedHere = lesson(now.getTime() - 120000);
  const typedThere = lesson(now.getTime() - 60000);
  const typedLater = lesson(now.getTime() + 60000);
  await userData.append([typedHere]);
  const removed = await request
    .POST("/_/sync/key-resets")
    .send({ family: Layout.EN_US.family, codePoint: A });
  equal(removed.status, 200);

  // Typed on keybr.com before the letter's statistics were removed, and after.
  const body = await sync([typedThere, typedLater]);
  equal(body.imported, 2);

  const stored: Result[] = [];
  for await (const result of userData.read()) {
    stored.push(result);
  }
  const data = ({ hitCount, missCount, timeToType }: any) => ({
    hitCount,
    missCount,
    timeToType,
  });
  // Neither lesson from before gives the letter any statistics.
  deepEqual(
    stored.map((result) => data(result.histogram.get(A))),
    [
      { hitCount: 0, missCount: 0, timeToType: 0 },
      { hitCount: 0, missCount: 0, timeToType: 0 },
      { hitCount: 10, missCount: 0, timeToType: 200 },
    ],
  );
  // The other letters are as they were.
  deepEqual(
    stored.map((result) => data(result.histogram.get(B))),
    [
      { hitCount: 10, missCount: 0, timeToType: 200 },
      { hitCount: 10, missCount: 0, timeToType: 200 },
      { hitCount: 10, missCount: 0, timeToType: 200 },
    ],
  );
});
