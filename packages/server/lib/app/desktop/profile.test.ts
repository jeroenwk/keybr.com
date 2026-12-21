import { test } from "node:test";
import { Application } from "@fastr/core";
import { User } from "@keybr/database";
import { type NamedUser } from "@keybr/pages-shared";
import { PublicId } from "@keybr/publicid";
import { deepEqual, equal, isNotNull, like, match } from "rich-assert";
import { kMain } from "../module.ts";
import { TestContext } from "../test/context.ts";
import { withDesktopMode } from "../test/desktop.ts";
import { startApp } from "../test/request.ts";

const context = new TestContext();

// The first bytes of a PNG and of a JPEG are enough to tell them apart.
const PNG = Buffer.concat([
  Buffer.from("89504e470d0a1a0a", "hex"),
  Buffer.from("png picture"),
]);
const JPEG = Buffer.concat([
  Buffer.from("ffd8ff", "hex"),
  Buffer.from("jpeg picture"),
]);

async function setup() {
  const request = startApp(context.get(Application, kMain));
  await request.GET("/_/sync/data").send(); // Creates the local user.
  const user = await User.findByEmail("me@keybr.local");
  isNotNull(user);
  /** The local account as the pages show it. */
  const publicUser = async () => {
    const response = await request
      .GET(`/_/profile/${new PublicId(user.id!).toString()}`)
      .send();
    return (await response.body.json()) as NamedUser;
  };
  const link = (account: object, image: Buffer | null = null) =>
    request
      .PUT("/_/desktop/profile")
      .send({ ...account, image: image?.toString("base64") ?? null });
  const unlink = () => request.DELETE("/_/desktop/profile").send();
  const avatar = (imageUrl: string) => request.GET(imageUrl).send();
  return { request, publicUser, link, unlink, avatar };
}

test("profile endpoints do not exist outside of the desktop app", async (ctx) => {
  ctx.after(withDesktopMode(false));

  const request = startApp(context.get(Application, kMain));

  equal(
    (
      await request
        .PUT("/_/desktop/profile")
        .send({ id: "abc123", name: "alice", hasPicture: false, image: null })
    ).status,
    404,
  );
  // A profile cannot be unlinked from its account.
  equal((await request.DELETE("/_/desktop/profile").send()).status, 405);
  equal((await request.GET("/_/desktop/avatar/abc123").send()).status, 404);
});

test("the local account takes the name and the picture of the keybr.com account", async (ctx) => {
  ctx.after(withDesktopMode(true));

  const { request, publicUser, link, avatar } = await setup();
  like(await publicUser(), { name: "me", imageUrl: null });

  const response = await link(
    { id: "abc123", name: "alice", hasPicture: true },
    PNG,
  );
  equal(response.status, 200);
  deepEqual(await response.body.json(), { changed: true });

  const user = await publicUser();
  like(user, { name: "alice" });
  isNotNull(user.imageUrl);

  // The app window loads the picture from this server, not from keybr.com.
  const image = await avatar(user.imageUrl!);
  equal(image.status, 200);
  match(image.headers.get("Content-Type") ?? "", /^image\/png/);
  deepEqual(await image.body.buffer(), PNG);

  // Every page carries it, for its header.
  const page = await request.GET("/").send();
  const data = /var __PAGE_DATA__ = (\{.*?\});<\/script>/s.exec(
    await page.body.text(),
  );
  isNotNull(data);
  like(JSON.parse(data[1]).publicUser, user);
});

test("linking the same account again changes nothing", async (ctx) => {
  ctx.after(withDesktopMode(true));

  const { publicUser, link, avatar } = await setup();
  await link({ id: "abc123", name: "alice", hasPicture: true }, PNG);
  const before = await publicUser();

  const response = await link(
    { id: "abc123", name: "alice", hasPicture: true },
    PNG,
  );
  deepEqual(await response.body.json(), { changed: false });
  deepEqual(await publicUser(), before);
});

test("a new picture changes the profile, and its address", async (ctx) => {
  ctx.after(withDesktopMode(true));

  const { publicUser, link, avatar } = await setup();
  await link({ id: "abc123", name: "alice", hasPicture: true }, PNG);
  const before = await publicUser();

  const response = await link(
    { id: "abc123", name: "alice", hasPicture: true },
    JPEG,
  );
  deepEqual(await response.body.json(), { changed: true });

  const user = await publicUser();
  equal(user.imageUrl !== before.imageUrl, true);
  const image = await avatar(user.imageUrl!);
  match(image.headers.get("Content-Type") ?? "", /^image\/jpeg/);
  deepEqual(await image.body.buffer(), JPEG);
});

test("a new name changes the profile; a picture that was not downloaded is kept", async (ctx) => {
  ctx.after(withDesktopMode(true));

  const { publicUser, link } = await setup();
  await link({ id: "abc123", name: "alice", hasPicture: true }, PNG);
  const { imageUrl } = await publicUser();

  // The app could not download the picture this time (`image` is null).
  const response = await link({
    id: "abc123",
    name: "alicia",
    hasPicture: true,
  });
  deepEqual(await response.body.json(), { changed: true });
  like(await publicUser(), { name: "alicia", imageUrl });
});

test("an account without a picture has none", async (ctx) => {
  ctx.after(withDesktopMode(true));

  const { publicUser, link, avatar } = await setup();
  await link({ id: "abc123", name: "alice", hasPicture: true }, PNG);
  const { imageUrl } = await publicUser();

  const response = await link({
    id: "abc123",
    name: "alice",
    hasPicture: false,
  });
  deepEqual(await response.body.json(), { changed: true });
  like(await publicUser(), { name: "alice", imageUrl: null });
  equal((await avatar(imageUrl!)).status, 404);
});

test("each profile has its own picture", async (ctx) => {
  ctx.after(withDesktopMode(true));

  const { request, link, avatar } = await setup();
  const activate = (id: string, name: string) =>
    request.PUT("/_/desktop/account").send({ id, name });
  /** The profile as the pages show it. */
  const profile = async (email: string) => {
    const user = await User.findByEmail(email);
    isNotNull(user);
    const response = await request
      .GET(`/_/profile/${new PublicId(user.id!).toString()}`)
      .send();
    return (await response.body.json()) as NamedUser;
  };

  await activate("abc123", "alice");
  await link({ id: "abc123", name: "alice", hasPicture: true }, PNG);
  const alice = await profile("me@keybr.local");

  await activate("zzz999", "bob");
  await link({ id: "zzz999", name: "bob", hasPicture: true }, JPEG);
  const bob = await profile("keybr-zzz999@keybr.local");
  like(bob, { name: "bob" });

  // Each profile keeps the picture of its own account.
  match(alice.imageUrl!, /^\/_\/desktop\/avatar\/[a-z0-9]+\?v=[0-9a-f]{16}$/);
  deepEqual(
    Buffer.from(await (await avatar(alice.imageUrl!)).body.buffer()),
    PNG,
  );
  deepEqual(
    Buffer.from(await (await avatar(bob.imageUrl!)).body.buffer()),
    JPEG,
  );
});

test("refuses what is not a profile", async (ctx) => {
  ctx.after(withDesktopMode(true));

  const { publicUser, link } = await setup();

  equal((await link({ id: "abc123", name: "alice" })).status, 400); // No picture flag.
  equal((await link({ name: "alice", hasPicture: true })).status, 400); // No account.
  equal(
    (
      await link(
        { id: "abc123", name: "alice", hasPicture: true },
        Buffer.from("<html>not a picture</html>"),
      )
    ).status,
    400,
  );
  // Nothing of that changed the profile.
  like(await publicUser(), { name: "me", imageUrl: null });
});
