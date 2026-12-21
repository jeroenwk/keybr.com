import { mkdirSync, statSync, writeFileSync } from "node:fs";
import { dirname } from "node:path";
import { test } from "node:test";
import { Application } from "@fastr/core";
import { DataDir } from "@keybr/config";
import { Layout } from "@keybr/keyboard";
import { PublicId } from "@keybr/publicid";
import { type Result, ResultFaker } from "@keybr/result";
import { UserDataFactory } from "@keybr/result-userdata";
import { deepEqual, equal, isTrue } from "rich-assert";
import { kMain } from "../module.ts";
import { TestContext } from "../test/context.ts";
import { startApp } from "../test/request.ts";
import { findUser } from "../test/sql.ts";
import { KeyResetsDatabase } from "./keyresets.ts";

const now = new Date("2001-02-03T04:05:06Z");

const context = new TestContext();

const A = /* "a" */ 0x0061;
const B = /* "b" */ 0x0062;
const C = /* "c" */ 0x0063;

const qwerty = Layout.EN_US.family;

// Lessons of the three letters: each with 10 hits, no miss, in 200 ms.
const faker = new ResultFaker({
  letters: [{ codePoint: A }, { codePoint: B }, { codePoint: C }] as any,
});

/** A lesson of the three letters, typed at the given time. */
const lesson = (timeStamp: number, layout = Layout.EN_US): Result =>
  faker.nextResult({ layout, timeStamp });

/** The data of a letter in a lesson: nothing when it was emptied. */
const data = (result: Result, codePoint: number) => {
  const { hitCount, missCount, timeToType } = result.histogram.get(codePoint)!;
  return { hitCount, missCount, timeToType };
};

async function setup() {
  const user = await findUser("user1@keybr.com");
  const request = startApp(context.get(Application, kMain));
  await request.become(user.id!);
  const userId = user.id!;
  const userData = context.get(UserDataFactory).load(new PublicId(userId));
  const keyResets = context.get(KeyResetsDatabase);
  const lessons = async () => {
    const results: Result[] = [];
    for await (const result of userData.read()) {
      results.push(result);
    }
    return results;
  };
  return { request, userId, userData, keyResets, lessons };
}

test("handle unauthenticated user", async (ctx) => {
  ctx.mock.timers.enable({ apis: ["Date"], now });

  const request = startApp(context.get(Application, kMain));

  equal(
    (
      await request
        .POST("/_/sync/key-resets")
        .send({ family: qwerty, codePoint: A })
    ).status,
    403,
  );
});

test("the statistics of a letter are removed from every lesson", async (ctx) => {
  ctx.mock.timers.enable({ apis: ["Date"], now });

  const { request, userId, userData, keyResets, lessons } = await setup();
  const older = lesson(1000);
  const latest = lesson(2000);
  const otherLayout = lesson(3000, Layout.EN_DVORAK);
  await userData.append([older, latest, otherLayout]);

  const response = await request
    .POST("/_/sync/key-resets")
    .send({ family: qwerty, codePoint: A });
  equal(response.status, 200);

  // Nothing is left of the letter in the lessons, and only there.
  const [first, second, third] = await lessons();
  deepEqual(data(first, A), { hitCount: 0, missCount: 0, timeToType: 0 });
  deepEqual(data(second, A), { hitCount: 0, missCount: 0, timeToType: 0 });
  deepEqual(data(first, B), data(older, B));
  deepEqual(data(first, C), data(older, C));
  deepEqual(third, otherLayout);
  // The lessons keep their own numbers.
  deepEqual(
    [first.length, first.time, first.errors, first.complexity, first.score],
    [older.length, older.time, older.errors, older.complexity, older.score],
  );
  isTrue(first.validate());
  deepEqual(await keyResets.get(userId), { [qwerty]: { [A]: now.getTime() } });

  // A lesson typed afterwards has the letter as any other.
  const afterwards = lesson(now.getTime() + 60000);
  await userData.append([afterwards]);
  deepEqual((await lessons()).at(-1), afterwards);
});

test("refuse what is not a letter", async (ctx) => {
  ctx.mock.timers.enable({ apis: ["Date"], now });

  const { request, userId, userData, keyResets, lessons } = await setup();
  const before = lesson(1000);
  await userData.append([before]);

  for (const body of [
    {},
    { family: qwerty },
    { family: "QWERTY!", codePoint: A },
    { family: "x".repeat(33), codePoint: A },
    { family: qwerty, codePoint: 0 },
    { family: qwerty, codePoint: 1.5 },
    { family: qwerty, codePoint: 0x110000 },
  ]) {
    equal((await request.POST("/_/sync/key-resets").send(body)).status, 400);
  }
  deepEqual(await keyResets.get(userId), {});
  deepEqual(await lessons(), [before]);
});

test("when the server starts, the lessons are brought in line with what was removed", async (ctx) => {
  ctx.mock.timers.enable({ apis: ["Date"], now });

  const { userId, userData, keyResets, lessons } = await setup();
  const older = lesson(1000);
  await userData.append([older, lesson(3000)]);
  // As a version which only remembered the removal left it, without
  // changing the lessons.
  const file = context.get(DataDir).userKeyResetsFile(userId);
  mkdirSync(dirname(file), { recursive: true });
  writeFileSync(file, JSON.stringify({ [qwerty]: { [A]: 2000 } }));

  await keyResets.applyStored();

  const [first, second] = await lessons();
  deepEqual(data(first, A), { hitCount: 0, missCount: 0, timeToType: 0 });
  deepEqual(data(first, B), data(older, B));
  isTrue(data(second, A).timeToType > 0); // Typed after it.

  // Again: there is nothing left to change, and the lessons are not touched.
  const stats = userData.file.path;
  const modified = statSync(stats).mtimeMs;
  await keyResets.applyStored();
  equal(statSync(stats).mtimeMs, modified);
});

test("deleting the lessons keeps what was removed", async (ctx) => {
  ctx.mock.timers.enable({ apis: ["Date"], now });

  const { request, userId, userData, keyResets } = await setup();
  await userData.append([lesson(1000)]);
  await request
    .POST("/_/sync/key-resets")
    .send({ family: qwerty, codePoint: A });

  equal((await request.DELETE("/_/sync/data").send()).status, 204);

  deepEqual(await keyResets.get(userId), { [qwerty]: { [A]: now.getTime() } });
});
