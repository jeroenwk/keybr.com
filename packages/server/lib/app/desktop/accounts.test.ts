import { mkdir, writeFile } from "node:fs/promises";
import { test } from "node:test";
import { Application } from "@fastr/core";
import { User } from "@keybr/database";
import { type NamedUser } from "@keybr/pages-shared";
import { PublicId } from "@keybr/publicid";
import { type Result, ResultFaker } from "@keybr/result";
import { formatMessage, parseFile } from "@keybr/result-io";
import { deepEqual, equal, isFalse, isNotNull, like } from "rich-assert";
import { kMain } from "../module.ts";
import { TestContext } from "../test/context.ts";
import { withDesktopMode } from "../test/desktop.ts";
import { startApp } from "../test/request.ts";
import { type Account, DesktopAccounts } from "./accounts.ts";

const faker = new ResultFaker();

const context = new TestContext();

const alice = { id: "abc123", name: "alice" };
const bob = { id: "zzz999", name: "bob" };

// The first bytes of a PNG are enough to tell a picture by.
const PNG = Buffer.concat([
  Buffer.from("89504e470d0a1a0a", "hex"),
  Buffer.from("png picture"),
]);

const accounts = context.get(DesktopAccounts);

async function setup() {
  const request = startApp(context.get(Application, kMain));
  await request.GET("/_/sync/data").send(); // Makes the profile of the app itself.
  const activate = async (account: Account) => {
    const response = await request.PUT("/_/desktop/account").send(account);
    equal(response.status, 200);
    return (await response.body.json()) as {
      switched: boolean;
      changed: boolean;
    };
  };
  /** The profile which the app shows. */
  const current = async () => {
    const user = await accounts.currentUser();
    const page = await request.GET("/").send();
    const data = /var __PAGE_DATA__ = (\{.*?\});<\/script>/s.exec(
      await page.body.text(),
    );
    isNotNull(data);
    const { name } = JSON.parse(data[1]).publicUser as NamedUser;
    return { id: user.id!, email: user.email!, name };
  };
  const addLesson = async (result: Result) => {
    const response = await request
      .POST("/_/sync/data")
      .type("application/octet-stream")
      .send(formatMessage([result]));
    equal(response.status, 204);
  };
  /** When the lessons of the profile which the app shows were typed. */
  const lessons = async () => {
    const response = await request.GET("/_/sync/data").send();
    equal(response.status, 200);
    const body = Buffer.from(await response.body.buffer());
    return body.length === 0
      ? []
      : [...parseFile(body)].map((result) => result.timeStamp);
  };
  const settings = async () =>
    (await (
      await request.GET("/_/sync/settings").send()
    ).body.json()) as object;
  const putSettings = (json: object) =>
    request.PUT("/_/sync/settings").send(json);
  return {
    request,
    activate,
    current,
    addLesson,
    lessons,
    settings,
    putSettings,
  };
}

test("account endpoints do not exist outside of the desktop app", async (ctx) => {
  ctx.after(withDesktopMode(false));

  const request = startApp(context.get(Application, kMain));

  equal((await request.PUT("/_/desktop/account").send(alice)).status, 404);
  equal(
    (await request.PUT("/_/desktop/account/original").send(alice)).status,
    404,
  );
});

test("each keybr.com account has its own profile", async (ctx) => {
  ctx.after(withDesktopMode(true));

  const { activate, current, addLesson, lessons, settings, putSettings } =
    await setup();

  // The profile of the app itself, with a lesson and a setting.
  const own = await current();
  like(own, { email: "me@keybr.local", name: "me" });
  const ownLesson = faker.nextResult();
  await addLesson(ownLesson);
  await putSettings({ "lesson.targetSpeed": 123 });

  // The first account takes it: the same profile, which shows its name from
  // now on.
  deepEqual(await activate(alice), { switched: false, changed: true });
  like(await current(), { id: own.id, name: "alice" });
  equal(await accounts.active(), alice.id);
  deepEqual(await lessons(), [ownLesson.timeStamp]);

  // Another account: a profile of its own, empty.
  deepEqual(await activate(bob), { switched: true, changed: true });
  const bobsProfile = await current();
  like(bobsProfile, { email: "keybr-zzz999@keybr.local", name: "bob" });
  isFalse(bobsProfile.id === own.id);
  deepEqual(await lessons(), []);
  deepEqual(await settings(), {});

  // What bob types stays in his profile.
  const bobsLesson = faker.nextResult();
  await addLesson(bobsLesson);
  await putSettings({ "lesson.targetSpeed": 200 });

  // Back to alice: her profile, as it was.
  deepEqual(await activate(alice), { switched: true, changed: true });
  like(await current(), { id: own.id, name: "alice" });
  deepEqual(await lessons(), [ownLesson.timeStamp]);
  like(await settings(), { "lesson.targetSpeed": 123 });
  // The same account again changes nothing.
  deepEqual(await activate(alice), { switched: false, changed: false });

  // A new name of the account is shown.
  deepEqual(await activate({ id: alice.id, name: "alicia" }), {
    switched: false,
    changed: true,
  });
  like(await current(), { name: "alicia" });

  deepEqual(await activate(bob), { switched: true, changed: true });
  deepEqual(await lessons(), [bobsLesson.timeStamp]);
  like(await settings(), { "lesson.targetSpeed": 200 });
});

test("the app shows the same profile when it starts again", async (ctx) => {
  ctx.after(withDesktopMode(true));

  const { activate } = await setup();
  await activate(bob);

  // The account is remembered; a new server does not have to be told.
  const restarted = new DesktopAccounts(accounts.dataDir);
  equal(await restarted.active(), bob.id);
  equal((await restarted.currentUser()).id, (await accounts.currentUser()).id);
});

test("a session of another user changes nothing", async (ctx) => {
  ctx.after(withDesktopMode(true));

  const { request, activate, addLesson, lessons } = await setup();
  await activate(alice);
  const lesson = faker.nextResult();
  await addLesson(lesson);

  const other = await User.login("other@keybr.local");
  await request.become(other.email!);

  // Everyone uses the profile which the app shows.
  deepEqual(await lessons(), [lesson.timeStamp]);
});

test("the profile of the app itself is made to belong to an account", async (ctx) => {
  ctx.after(withDesktopMode(true));

  const { request, activate, current, addLesson, lessons } = await setup();

  // As an app with one profile for all accounts leaves it: the profile is
  // linked to the account which signed in last, and has their picture.
  const own = await current();
  const lesson = faker.nextResult();
  await addLesson(lesson);
  const link = (account: Account) =>
    request
      .PUT("/_/desktop/profile")
      .send({ ...account, hasPicture: false, image: null });
  equal((await link(bob)).status, 200);
  like(await current(), { name: "bob" });
  const legacyPicture = accounts.dataDir.dataPath("linked_account", "picture");
  await mkdir(accounts.dataDir.dataPath("linked_account"), { recursive: true });
  await writeFile(legacyPicture, PNG);

  // The app says which account the profile was synced with first.
  const response = await request.PUT("/_/desktop/account/original").send(alice);
  equal(response.status, 204);

  // The profile belongs to that account now, and the app still shows it.
  like(await current(), { id: own.id, name: "alice" });
  equal((await lessons()).length, 1);
  const picture = await request
    .GET(`/_/desktop/avatar/${new PublicId(own.id)}`)
    .send();
  equal(picture.status, 200);
  deepEqual(Buffer.from(await picture.body.buffer()), PNG);

  // So the other account gets a profile of its own.
  deepEqual(await activate(bob), { switched: true, changed: true });
  deepEqual(await lessons(), []);
  deepEqual(await activate(alice), { switched: true, changed: true });
  deepEqual(await lessons(), [lesson.timeStamp]);
});

test("refuses what is not an account", async (ctx) => {
  ctx.after(withDesktopMode(true));

  const { request, current } = await setup();

  for (const body of [
    { id: "not an id!", name: "x" },
    { name: "x" },
    { id: "abc123", name: "" },
  ]) {
    equal((await request.PUT("/_/desktop/account").send(body)).status, 400);
  }
  like(await current(), { email: "me@keybr.local", name: "me" });
});
