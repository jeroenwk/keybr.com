import { readFileSync } from "node:fs";
import { test } from "node:test";
import { Application } from "@fastr/core";
import { DataDir } from "@keybr/config";
import { type KeyResets } from "@keybr/result";
import { deepEqual, equal, isTrue } from "rich-assert";
import { kMain } from "../module.ts";
import { TestContext } from "../test/context.ts";
import { startApp } from "../test/request.ts";
import { findUser } from "../test/sql.ts";

const now = new Date("2001-02-03T04:05:06Z");

const context = new TestContext();

const A = /* "a" */ 0x0061;

async function setup() {
  const user = await findUser("user1@keybr.com");
  const request = startApp(context.get(Application, kMain));
  await request.become(user.id!);
  const getResets = async () => {
    const response = await request.GET("/_/sync/key-resets").send();
    equal(response.status, 200);
    return (await response.body.json<{ resets: KeyResets }>()).resets;
  };
  return { request, user, getResets };
}

test("handle unauthenticated user", async (ctx) => {
  ctx.mock.timers.enable({ apis: ["Date"], now });

  const request = startApp(context.get(Application, kMain));

  equal((await request.GET("/_/sync/key-resets").send()).status, 403);
  equal(
    (
      await request
        .POST("/_/sync/key-resets")
        .send({ family: "qwerty", codePoint: A })
    ).status,
    403,
  );
});

test("nothing is reset for a new user", async (ctx) => {
  ctx.mock.timers.enable({ apis: ["Date"], now });

  const { getResets } = await setup();

  deepEqual(await getResets(), {});
});

test("reset a letter, and read it back", async (ctx) => {
  ctx.mock.timers.enable({ apis: ["Date"], now });

  const { request, user, getResets } = await setup();

  const response = await request
    .POST("/_/sync/key-resets")
    .send({ family: "qwerty", codePoint: A });
  equal(response.status, 200);
  deepEqual((await response.body.json<{ resets: KeyResets }>()).resets, {
    qwerty: { [A]: now.getTime() },
  });

  // The same answer later, from the file of the user.
  deepEqual(await getResets(), { qwerty: { [A]: now.getTime() } });
  deepEqual(
    JSON.parse(
      readFileSync(context.get(DataDir).userKeyResetsFile(user.id!), "utf-8"),
    ),
    { qwerty: { [A]: now.getTime() } },
  );

  // Another letter, and another layout family.
  await request
    .POST("/_/sync/key-resets")
    .send({ family: "dvorak", codePoint: /* "b" */ 0x0062 });
  deepEqual(await getResets(), {
    qwerty: { [A]: now.getTime() },
    dvorak: { [0x0062]: now.getTime() },
  });
});

test("refuse what is not a letter", async (ctx) => {
  ctx.mock.timers.enable({ apis: ["Date"], now });

  const { request, getResets } = await setup();

  for (const body of [
    {},
    { family: "qwerty" },
    { family: "QWERTY!", codePoint: A },
    { family: "x".repeat(33), codePoint: A },
    { family: "qwerty", codePoint: 0 },
    { family: "qwerty", codePoint: 1.5 },
    { family: "qwerty", codePoint: 0x110000 },
  ]) {
    equal((await request.POST("/_/sync/key-resets").send(body)).status, 400);
  }
  deepEqual(await getResets(), {});
});

test("deleting the lessons deletes the resets", async (ctx) => {
  ctx.mock.timers.enable({ apis: ["Date"], now });

  const { request, getResets } = await setup();
  await request
    .POST("/_/sync/key-resets")
    .send({ family: "qwerty", codePoint: A });
  isTrue(Object.keys(await getResets()).length > 0);

  equal((await request.DELETE("/_/sync/data").send()).status, 204);

  deepEqual(await getResets(), {});
});
