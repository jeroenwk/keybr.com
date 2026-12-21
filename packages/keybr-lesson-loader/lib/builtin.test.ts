import { readFileSync } from "node:fs";
import { test } from "node:test";
import { fileURLToPath } from "node:url";
import { Language } from "@keybr/keyboard";
import { type StoryRequest } from "@keybr/lesson";
import { Letter, makePhoneticModel } from "@keybr/phonetic-model";
import { deepEqual, equal, isNotNull, isNull } from "rich-assert";
import { makeBuiltInStories } from "./builtin.ts";
import { en } from "./stories/en.ts";
import { fr } from "./stories/fr.ts";

const request: StoryRequest = {
  server: "zai-api",
  model: "glm-5.4",
  effort: "low",
  language: "fr",
  size: 40,
  letters: "eirnutsal",
  locked: "oémcd",
  maxLocked: 0,
  age: 30,
  themes: [],
  focus: null,
  punctuation: false,
  plainAccents: false,
  review: false,
  words: [],
  previous: [],
};

function setup(ids: readonly string[] = []) {
  let seen = ids;
  const stories = makeBuiltInStories({
    get: () => seen,
    set: (ids) => {
      seen = ids;
    },
  });
  return { stories, seen: () => seen };
}

/** The letters of a language, in the order of the guided lessons. */
function lettersOf(id: string): string {
  const path = `../../keybr-phonetic-model/assets/model-${id}.data`;
  const data = readFileSync(fileURLToPath(new URL(path, import.meta.url)));
  const model = makePhoneticModel(Language.ALL.get(id), new Uint8Array(data));
  return Letter.frequencyOrder(model.letters)
    .map(({ codePoint }) => String.fromCodePoint(codePoint))
    .join("");
}

for (const [language, count] of [
  ["en", en.length],
  ["en-GB", en.length],
  ["fr", fr.length],
] as const) {
  test(`stories from the ninth letter: ${language}`, () => {
    const letters = lettersOf(language);
    let last = 0;
    for (let n = 9; n <= letters.length; n++) {
      const { stories } = setup();
      const step = { ...request, language, letters: letters.slice(0, n) };
      const texts = new Set<string>();
      for (;;) {
        const { text } = stories(step)!;
        if (texts.has(text)) {
          break;
        }
        texts.add(text);
      }
      equal(texts.size >= 4, true, `${n} letters: ${texts.size} stories`);
      equal(texts.size >= last, true);
      last = texts.size;
    }
    equal(last, count);
    equal(last >= 20, true);
  });
}

test("the stories have only characters that are kept in the lessons", () => {
  for (const text of [...en, ...fr]) {
    deepEqual(text.match(/[^\p{L} .,:!?]/gu), null);
    equal(text, text.normalize());
    equal(text.split(" ").length >= 120, true);
  }
});

test("no story", () => {
  isNull(setup().stories({ ...request, language: "de" }));
  isNull(setup().stories({ ...request, letters: "eirnut" }));
});

test("begin with the stories that were not shown", () => {
  const { stories, seen } = setup(["fr-2", "fr-0", "fr-3"]);
  equal(stories(request)?.text, fr[1]);
  deepEqual(seen(), ["fr-2", "fr-0", "fr-3", "fr-1"]);
  equal(stories(request)?.text, fr[2]);
  deepEqual(seen(), ["fr-0", "fr-3", "fr-1", "fr-2"]);
});

test("prefer the focused letter", () => {
  const letters = "eniarltosudycghpmkbwfzvxqj";
  const { stories } = setup();
  const story = stories({ ...request, language: "en", letters, focus: "q" });
  isNotNull(story);
  equal(story!.text.startsWith("The queen requires quiet."), true);
});
