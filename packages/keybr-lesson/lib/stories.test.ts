import { test } from "node:test";
import { deepEqual, equal, isNull } from "rich-assert";
import { Stories, type Story, type StoryRequest } from "./stories.ts";

const request: StoryRequest = {
  server: "zai-api",
  model: "glm-5.4",
  effort: "low",
  language: "fr",
  size: 40,
  letters: "eirnutsalo",
  focus: null,
  punctuation: false,
  plainAccents: false,
  review: false,
  locked: "émcd",
  maxLocked: 0,
  age: 30,
  themes: [],
  words: [],
  previous: [],
};

function setup(builtIn: readonly string[] = []) {
  const rest = [...builtIn];
  const calls: {
    request: StoryRequest;
    signal: AbortSignal;
    resolve: (story: Story) => void;
    reject: (error: Error) => void;
  }[] = [];
  const stories = new Stories(
    (request, signal) =>
      new Promise((resolve, reject) => {
        calls.push({ request, signal, resolve, reject });
      }),
    () => {
      const text = rest.shift();
      return text != null ? { text } : null;
    },
  );
  return { calls, stories };
}

const tick = () => new Promise((resolve) => setTimeout(resolve, 0));

test("write the next story while typing the current one", async () => {
  const { calls, stories } = setup();
  let events = 0;
  stories.subscribe(() => {
    events += 1;
  });

  isNull(stories.take(request));
  equal(stories.getState().type, "writing");
  equal(calls.length, 1);
  calls[0].resolve({ text: "la rue est noire." });
  await tick();
  equal(stories.getState().type, "ready");
  equal(events, 2);

  deepEqual(stories.take(request), { text: "la rue est noire." });
  equal(calls.length, 2);
  deepEqual(calls[1].request.previous, ["la rue est noire."]);
  equal(stories.getState().type, "ready");

  // Completed before the next story is ready.
  isNull(stories.take(request));
  equal(calls.length, 2);
  equal(stories.getState().type, "writing");
  calls[1].resolve({ text: "il est tout seul." });
  await tick();
  deepEqual(stories.take(request), { text: "il est tout seul." });
});

test("a story remains usable with more letters, but not with less", async () => {
  const { calls, stories } = setup();
  stories.take(request);
  calls[0].resolve({ text: "Il est tout seul." });
  await tick();
  deepEqual(stories.take({ ...request, letters: request.letters + "é" }), {
    text: "Il est tout seul.",
  });
  calls[1].resolve({ text: "été" });
  await tick();
  isNull(stories.take(request));
});

test("start over when the settings are changed", async () => {
  const { calls, stories } = setup();
  stories.take(request);
  isNull(stories.take({ ...request, size: 100 }));
  equal(calls.length, 2);
  equal(calls[0].signal.aborted, true);
  calls[0].resolve({ text: "non" });
  await tick();
  equal(stories.getState().type, "writing");
});

test("show an error only if a story is needed", async () => {
  const { calls, stories } = setup();
  stories.take(request);
  calls[0].reject(new Error("one"));
  await tick();
  const state = stories.getState();
  equal(state.type === "error" && state.error.message, "one");
  stories.retry();
  equal(stories.getState().type, "writing");
  calls[1].resolve({ text: "oui" });
  await tick();

  deepEqual(stories.take(request), { text: "oui" });
  calls[2].reject(new Error("two"));
  await tick();
  equal(stories.getState().type, "ready");
  isNull(stories.take(request)); // Tries again.
  equal(calls.length, 4);
  equal(stories.getState().type, "writing");
});

test("a story can have some locked letters", async () => {
  const { calls, stories } = setup();
  const some = { ...request, maxLocked: 0.1 };
  stories.take(some);
  calls[0].resolve({ text: "un chat est sur la route" }); // 2 of 19.
  await tick();
  isNull(stories.take(some));
  calls[1].resolve({ text: "un chat est sur la route noire" }); // 2 of 24.
  await tick();
  deepEqual(stories.take(some), { text: "un chat est sur la route noire" });
});

test("type a story in parts", async () => {
  const { calls, stories } = setup();
  const text = "La rue noire. Il lit tout. Elle est seule. Une rose rare. Oui.";
  isNull(stories.part(request, 6));
  calls[0].resolve({ text });
  await tick();
  const part = () => stories.part(request, 6)?.sentences.join(" ");
  equal(part(), "La rue noire. Il lit tout.");
  // The same part until it is typed.
  equal(part(), "La rue noire. Il lit tout.");
  equal(stories.getCurrent()?.text, text);
  stories.advance();
  // The last sentence is too short for a part of its own.
  equal(part(), "Elle est seule. Une rose rare. Oui.");
  equal(calls.length, 2); // The next story is written meanwhile.
  stories.advance();
  isNull(stories.part(request, 6));
  calls[1].resolve({ text: "Une autre." });
  await tick();
  equal(part(), "Une autre.");
});

test("a part has at least one sentence", async () => {
  const { calls, stories } = setup();
  stories.part(request, 1);
  calls[0].resolve({ text: "Il lit tout seul. Elle est sans nous." });
  await tick();
  deepEqual(stories.part(request, 1)?.sentences, ["Il lit tout seul."]);
});

test("load a story", async () => {
  const { calls, stories } = setup();
  stories.load({ text: "Une histoire aimée. Avec deux phrases." });
  deepEqual(stories.part(request, 3)?.sentences, ["Une histoire aimée."]);
  equal(calls.length, 0);
  stories.advance();
  deepEqual(stories.part(request, 3)?.sentences, ["Avec deux phrases."]);
});

test("other story settings drop the current story", async () => {
  const { calls, stories } = setup();
  stories.part(request, 100);
  calls[0].resolve({ text: "Une rue." });
  await tick();
  equal(stories.part(request, 100)?.sentences.length, 1);
  isNull(stories.part({ ...request, age: 8 }, 100));
  isNull(stories.getCurrent());
});

test("type built-in stories until the first one is written", async () => {
  const { calls, stories } = setup(["Une rue.", "Un train.", "Un rat."]);
  const part = () => stories.part(request, 6)?.sentences.join(" ");
  // At once, while a story is being written.
  equal(part(), "Une rue.");
  equal(part(), "Une rue.");
  equal(calls.length, 1);
  deepEqual(calls[0].request.previous, ["Une rue."]);
  equal(stories.getState().type, "writing");
  stories.advance();
  equal(part(), "Un train.");
  equal(calls.length, 1);
  calls[0].resolve({ text: "Il est tout seul." });
  await tick();
  equal(stories.getState().type, "ready");
  equal(part(), "Un train."); // Not replaced while it is being typed.
  stories.advance();
  equal(part(), "Il est tout seul.");
  equal(calls.length, 2);
  // Typed before the next one is written.
  stories.advance();
  equal(part(), "Un rat.");
  equal(stories.getState().type, "writing");
});

test("show an error while typing a built-in story", async () => {
  const { calls, stories } = setup(["Une rue.", "Un train."]);
  stories.part(request, 6);
  calls[0].reject(new Error("one"));
  await tick();
  equal(stories.getState().type, "error");
  equal(stories.getCurrent()?.text, "Une rue.");
  // Tries again with the next story.
  stories.advance();
  equal(stories.part(request, 6)?.story.text, "Un train.");
  equal(calls.length, 2);
  equal(stories.getState().type, "writing");
});

test("no current story when there is none to type", async () => {
  const { stories } = setup(["Une rue."]);
  stories.part(request, 6);
  stories.advance();
  isNull(stories.part(request, 6));
  isNull(stories.getCurrent());
});
