import { stat } from "node:fs/promises";
import { createServer } from "node:http";
import { type AddressInfo } from "node:net";
import { after, before, beforeEach, test } from "node:test";
import { Application } from "@fastr/core";
import { DataDir } from "@keybr/config";
import { deepEqual, equal, includes } from "rich-assert";
import { kMain } from "../module.ts";
import { TestContext } from "../test/context.ts";
import { startApp, type TestRequest } from "../test/request.ts";
import { findUser } from "../test/sql.ts";

const context = new TestContext();

const email = "user1@keybr.com";
let requests: any[] = [];
let answer: { status: number; body: any };

const ai = createServer((req, res) => {
  const chunks: Buffer[] = [];
  req
    .on("data", (chunk) => chunks.push(chunk))
    .on("end", () => {
      requests.push({
        url: req.url,
        key: req.headers.authorization,
        ...JSON.parse(Buffer.concat(chunks).toString()),
      });
      res
        .writeHead(answer.status, { "Content-Type": "application/json" })
        .end(JSON.stringify(answer.body));
    });
});

before(async () => {
  await new Promise<void>((resolve) => ai.listen(0, "127.0.0.1", resolve));
  const { port } = ai.address() as AddressInfo;
  process.env.KEYBR_AI_URL = `http://127.0.0.1:${port}`;
});

after(() => {
  delete process.env.KEYBR_AI_URL;
  ai.close();
});

const story =
  "La nuit est lente. Un rat seul erre sur la terre. Il sent une tarte et la tire.";

beforeEach(() => {
  requests = [];
  answer = {
    status: 200,
    body: { choices: [{ message: { content: story } }] },
  };
});

const storyRequest = {
  server: "zai-coding",
  model: "glm-5.3-flash",
  effort: "high",
  language: "fr",
  size: 20,
  letters: "eirnutsalo",
  focus: "o",
  punctuation: false,
  plainAccents: false,
  review: false,
  locked: "émcd",
  maxLocked: 0,
  age: 30,
  themes: [],
  words: ["tout"],
  previous: [],
};

async function send(request: TestRequest, body: unknown = storyRequest) {
  const response = await request.POST("/_/ai/story").send(body as any);
  return (await response.body.json()) as any;
}

test("refuse anonymous users", async () => {
  const request = startApp(context.get(Application, kMain));
  equal((await request.GET("/_/ai/keys").send()).status, 403);
  equal((await request.POST("/_/ai/story").send(storyRequest)).status, 403);
});

test("save the key, and write a story", async () => {
  const request = startApp(context.get(Application, kMain));
  await request.become((await findUser(email)).id!);
  includes((await send(request)).error.message, "No API key");
  equal(requests.length, 0);

  const put = await request
    .PUT("/_/ai/keys")
    .send({ server: "zai-coding", key: " secret.key " });
  deepEqual(await put.body.json(), { servers: ["zai-coding"] });
  const get = await request.GET("/_/ai/keys").send();
  deepEqual(await get.body.json(), { servers: ["zai-coding"] });
  const { id } = await findUser(email);
  const file = context.get(DataDir).userKeysFile(id!);
  equal((await stat(file)).mode & 0o777, 0o600);

  deepEqual(await send(request), { text: story });
  equal(requests.length, 1);
  const [{ url, key, model, reasoning_effort }] = requests;
  deepEqual(
    { url, key, model, reasoning_effort },
    {
      url: "/chat/completions",
      key: "Bearer secret.key",
      model: "glm-5.3-flash",
      reasoning_effort: "high",
    },
  );

  // Each server has its own key.
  includes(
    (await send(request, { ...storyRequest, server: "zai-api" })).error.message,
    "pay per use",
  );

  await request.PUT("/_/ai/keys").send({ server: "zai-coding", key: null });
  includes((await send(request)).error.message, "No API key");
});

test("explain the errors", async () => {
  const request = startApp(context.get(Application, kMain));
  await request.become((await findUser(email)).id!);
  const bad = await request
    .PUT("/_/ai/keys")
    .send({ server: "zai-coding", key: "a b" });
  includes(((await bad.body.json()) as any).error.message, "not an API key");
  await request.PUT("/_/ai/keys").send({ server: "zai-coding", key: "x" });
  answer = { status: 401, body: { error: { message: "token expired" } } };
  includes(
    (await send(request)).error.message,
    "refused the API key: token expired",
  );
  answer = { status: 429, body: { error: { message: "Usage limit reached" } } };
  includes((await send(request)).error.message, "Usage limit reached");
  const invalid = await request
    .POST("/_/ai/story")
    .send({ ...storyRequest, server: "http://localhost" });
  equal(invalid.status, 400);
});

test("like stories", async () => {
  const anonymous = startApp(context.get(Application, kMain));
  equal((await anonymous.GET("/_/ai/liked").send()).status, 403);

  const request = startApp(context.get(Application, kMain));
  await request.become((await findUser(email)).id!);
  const list = async () =>
    ((await (await request.GET("/_/ai/liked").send()).body.json()) as any)
      .stories;
  deepEqual(await list(), []);

  const like = (text: string) =>
    request.POST("/_/ai/liked").send({ text, language: "fr" });
  await like("La rue est noire.");
  await like("Il est seul.");
  await like("La rue est noire."); // Already liked.
  const stories = await list();
  deepEqual(
    stories.map(({ text, language }: any) => ({ text, language })),
    [
      { text: "Il est seul.", language: "fr" },
      { text: "La rue est noire.", language: "fr" },
    ],
  );

  equal((await like("")).status, 400);
  equal(
    (await request.POST("/_/ai/liked").send({ text: "x", language: "xx" }))
      .status,
    400,
  );

  await request.DELETE(`/_/ai/liked/${stories[0].id}`).send();
  deepEqual(
    (await list()).map(({ text }: any) => text),
    ["La rue est noire."],
  );
});
