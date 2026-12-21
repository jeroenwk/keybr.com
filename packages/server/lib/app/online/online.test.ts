import { createServer, type IncomingMessage } from "node:http";
import { type AddressInfo } from "node:net";
import { after, afterEach, before, beforeEach, test } from "node:test";
import { Application } from "@fastr/core";
import { Layout } from "@keybr/keyboard";
import { type Result, ResultFaker } from "@keybr/result";
import {
  fileChunk,
  fileHeader,
  formatMessage,
  parseFile,
  parseMessage,
} from "@keybr/result-io";
import { deepEqual, equal, includes, isNull } from "rich-assert";
import { kGame, kMain } from "../module.ts";
import { TestContext } from "../test/context.ts";
import { startApp, type TestRequest } from "../test/request.ts";
import { parseLoginLink } from "./client.ts";

const context = new TestContext();
// Differs between tests, so that they do not use the same lessons.
let now = new Date("2001-02-03T04:05:06Z").getTime();

// A fake keybr.com with two accounts; the login token is also the session id.
const lessons = new Map<string, Result[]>();
const emailed: string[] = [];
let uploads = 0;
let expired = false;
let down = false;

const online = createServer((req, res) => {
  handle(req).then(
    ({ status = 200, headers = {}, body = "" }) => {
      res.writeHead(status, headers).end(body);
    },
    () => {
      res.writeHead(500).end();
    },
  );
});

async function handle(req: IncomingMessage): Promise<{
  status?: number;
  headers?: Record<string, string>;
  body?: string | Uint8Array;
}> {
  const chunks: Buffer[] = [];
  for await (const chunk of req) {
    chunks.push(chunk);
  }
  const body = Buffer.concat(chunks);
  const path = req.url!;
  if (down) {
    return { status: 500 };
  }
  if (path === "/auth/login/register-email") {
    emailed.push(JSON.parse(String(body)).email);
    return { body: "{}" };
  }
  const token = /^\/login\/(.+)$/.exec(path)?.[1];
  if (token != null) {
    return lessons.has(token)
      ? {
          status: 302,
          headers: {
            "Location": "/account",
            "Set-Cookie": `session=${token}; Path=/; HttpOnly`,
          },
        }
      : { status: 403 };
  }
  const name = /session=(\w+)/.exec(req.headers.cookie ?? "")?.[1] ?? "";
  const data = lessons.get(name);
  if (data == null || expired) {
    return { status: 403 };
  }
  switch (`${req.method} ${path}`) {
    case "GET /account":
      return {
        body: `<script>var __PAGE_DATA__ = {"user":{"email":"${name}@x.org"}};</script>`,
      };
    case "GET /_/sync/settings":
      return { body: `{"textInput.font":"${name}"}` };
    case "GET /_/sync/data":
      return {
        body:
          data.length > 0
            ? Buffer.concat([fileHeader(), fileChunk(data)])
            : undefined,
      };
    case "POST /_/sync/data":
      uploads += 1;
      data.push(...parseMessage(new Uint8Array(body)));
      return { status: 204 };
  }
  return { status: 404 };
}

before(async () => {
  await new Promise<void>((resolve) => online.listen(0, "127.0.0.1", resolve));
  const { port } = online.address() as AddressInfo;
  process.env.KEYBR_ONLINE_URL = `http://127.0.0.1:${port}`;
});

after(() => {
  delete process.env.KEYBR_ONLINE_URL;
  online.close();
});

beforeEach(() => {
  process.env.KEYBR_SERVER = "1";
  now += 24 * 3600 * 1000;
  lessons.clear();
  lessons.set("alice", []);
  lessons.set("bob", []);
  emailed.length = 0;
  uploads = 0;
  expired = false;
  down = false;
});

afterEach(() => {
  delete process.env.KEYBR_SERVER;
});

async function signIn(request: TestRequest, token: string) {
  const response = await request
    .POST("/_/online/sign-in")
    .send({ link: `https://www.keybr.com/login/${token}` });
  equal(response.status, 200);
  return (await response.body.json()) as any;
}

async function stored(request: TestRequest): Promise<number[]> {
  const response = await request.GET("/_/sync/data").send();
  equal(response.status, 200);
  const data = new Uint8Array(await response.body.buffer());
  return data.length > 0 ? [...parseFile(data)].map((r) => r.timeStamp) : [];
}

async function type(request: TestRequest, ...results: Result[]) {
  const response = await request
    .POST("/_/sync/data")
    .type("application/octet-stream")
    .send(Buffer.from(formatMessage(results)));
  equal(response.status, 204);
}

const timeStamps = (name: string) => lessons.get(name)!.map((r) => r.timeStamp);

test("parse login link", () => {
  equal(parseLoginLink(" https://www.keybr.com/login/aB1\n"), "aB1");
  equal(parseLoginLink("https://keybr.com/login/aB1"), "aB1");
  isNull(parseLoginLink("http://www.keybr.com/login/aB1"));
  isNull(parseLoginLink("https://www.keybr.com.evil.org/login/aB1"));
  isNull(parseLoginLink("https://evil.org/https://www.keybr.com/login/aB1"));
  isNull(parseLoginLink("https://www.keybr.com/login/../account"));
});

test("only the sign in page is accessible without signing in", async () => {
  const request = startApp(context.get(Application, kMain));
  for (const path of [
    "/",
    "/nl",
    "/profile",
    "/profile/5xqdynp",
    "/auth/logout",
    "/login/xyz",
  ]) {
    const { status, headers } = await request.GET(path).send();
    equal(status, 302, path);
    equal(headers.get("Location"), "/account");
  }
  for (const path of [
    "/_/sync/data",
    "/_/sync/data/5xqdynp",
    "/_/sync/settings",
    "/_/high-scores",
  ]) {
    equal((await request.GET(path).send()).status, 403, path);
  }
  equal((await request.POST("/_/online/sync").send()).status, 403);
  equal((await request.DELETE("/_/sync/data").send()).status, 403);
  equal((await request.GET("/nl/account").send()).status, 200);
  const page = await request.GET("/account").send();
  equal(page.status, 200);
  includes(await page.body.text(), '"onlineLogin":true');

  const game = startApp(context.get(Application, kGame));
  equal((await game.GET("/_/game/server").send()).status, 403);
});

test("keybr.com sends the login link", async () => {
  const request = startApp(context.get(Application, kMain));
  const { status } = await request
    .POST("/auth/login/register-email")
    .send({ email: "alice@x.org" });
  equal(status, 200);
  deepEqual(emailed, ["alice@x.org"]);
});

test("invalid links are refused", async () => {
  const request = startApp(context.get(Application, kMain));
  includes((await signIn(request, "nobody")).error.message, "expired");
  includes((await signIn(request, "a/b")).error.message, "not a keybr.com");
  equal((await request.GET("/_/sync/data").send()).status, 403);
});

test("different people sign in, each with their own lessons", async () => {
  const faker = new ResultFaker({ timeStamp: now });
  const [a1, a2, b1] = [
    faker.nextResult(),
    faker.nextResult(),
    faker.nextResult(),
  ];
  lessons.get("alice")!.push(a1);
  lessons.get("bob")!.push(b1);
  const request = startApp(context.get(Application, kMain));

  deepEqual(await signIn(request, "alice"), {});
  equal(await request.who(), "alice@x.org");
  deepEqual(await stored(request), [a1.timeStamp]);
  const settings = await request.GET("/_/sync/settings").send();
  deepEqual(await settings.body.json(), { "textInput.font": "alice" });

  // A new lesson goes to keybr.com, at the latest when signing out.
  await type(request, a2);
  equal((await request.POST("/_/online/sign-out").send()).status, 204);
  deepEqual(timeStamps("alice"), [a1.timeStamp, a2.timeStamp]);
  equal((await request.GET("/_/sync/data").send()).status, 403);

  await signIn(request, "bob");
  equal(await request.who(), "bob@x.org");
  deepEqual(await stored(request), [b1.timeStamp]);
  deepEqual(timeStamps("bob"), [b1.timeStamp]);

  await request.POST("/_/online/sign-out").send();
  await signIn(request, "alice");
  deepEqual(await stored(request), [a1.timeStamp, a2.timeStamp]);
  equal(uploads, 1);
});

test("lessons are kept and sent later if keybr.com is down", async () => {
  const faker = new ResultFaker({ timeStamp: now });
  const [r1, r2] = [faker.nextResult(), faker.nextResult()];
  const request = startApp(context.get(Application, kMain));
  await signIn(request, "alice");

  down = true;
  await type(request, r1);
  const failed = await request.POST("/_/online/sync").send();
  includes(((await failed.body.json()) as any).error.message, "try again");
  deepEqual(await stored(request), [r1.timeStamp]);
  deepEqual(timeStamps("alice"), []);

  down = false;
  await type(request, r2);
  const sync = await request.POST("/_/online/sync").send();
  deepEqual(await sync.body.json(), { downloaded: 0, uploaded: 1 });
  deepEqual(timeStamps("alice").sort(), [r1.timeStamp, r2.timeStamp]);
});

test("an uploaded lesson is not uploaded again by the next sync", async () => {
  const request = startApp(context.get(Application, kMain));
  await signIn(request, "alice");
  // Milliseconds are not stored.
  const r = new ResultFaker({ timeStamp: now + 789 }).nextResult();
  await type(request, r);
  for (let i = 0; uploads === 0 && i < 200; i++) {
    await new Promise((resolve) => setTimeout(resolve, 10));
  }
  lessons.get("alice")!.length = 0; // Not visible on keybr.com yet.
  await request.POST("/_/online/sync").send();
  equal(uploads, 1);
});

test("a lesson from keybr.com typed before the statistics of a letter were removed loses the data of the letter", async () => {
  const request = startApp(context.get(Application, kMain));
  await signIn(request, "alice");
  const A = /* "a" */ 0x0061;
  // Lessons of the three letters: each with 10 hits, no miss, in 200 ms.
  const lesson = (timeStamp: number) =>
    new ResultFaker({
      layout: Layout.EN_US,
      letters: [
        { codePoint: A },
        { codePoint: 0x0062 },
        { codePoint: 0x0063 },
      ] as any,
    }).nextResult({ timeStamp });
  const typedHere = lesson(now - 120000);
  const typedThere = lesson(now - 60000);
  await type(request, typedHere);
  const removed = await request
    .POST("/_/sync/key-resets")
    .send({ family: Layout.EN_US.family, codePoint: A });
  equal(removed.status, 200);

  lessons.get("alice")!.push(typedThere);
  const response = await request.POST("/_/online/sync").send();
  equal(response.status, 200);
  // Here, neither lesson from before gives the letter any statistics.
  const data = (result: Result) => {
    const { hitCount, missCount, timeToType } = result.histogram.get(A)!;
    return { hitCount, missCount, timeToType };
  };
  const downloaded = await request.GET("/_/sync/data").send();
  const local = [...parseFile(new Uint8Array(await downloaded.body.buffer()))];
  deepEqual(local.map(data), [
    { hitCount: 0, missCount: 0, timeToType: 0 },
    { hitCount: 0, missCount: 0, timeToType: 0 },
  ]);
});

test("explain an expired keybr.com session", async () => {
  const request = startApp(context.get(Application, kMain));
  await signIn(request, "alice");
  expired = true;
  const response = await request.POST("/_/online/sync").send();
  includes(((await response.body.json()) as any).error.message, "expired");
  equal((await request.GET("/_/sync/data").send()).status, 200);
});

test("nothing changes outside of server mode", async () => {
  delete process.env.KEYBR_SERVER;
  const request = startApp(context.get(Application, kMain));
  const page = await request
    .GET("/")
    .header("X-Forwarded-Host", "www.keybr.com")
    .header("X-Forwarded-Proto", "https")
    .send();
  equal(page.status, 200);
  const { status } = await request
    .POST("/_/online/sign-in")
    .send({ link: "https://www.keybr.com/login/alice" });
  equal(status, 404);
});
