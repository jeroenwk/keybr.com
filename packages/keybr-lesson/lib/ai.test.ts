import { test } from "node:test";
import { Layout, loadKeyboard } from "@keybr/keyboard";
import { FakePhoneticModel, Letter } from "@keybr/phonetic-model";
import { LCG } from "@keybr/rand";
import { makeKeyStatsMap } from "@keybr/result";
import { Settings } from "@keybr/settings";
import { deepEqual, equal } from "rich-assert";
import { AiLesson } from "./ai.ts";
import { fakeKeyStatsMap, printLessonKeys } from "./fakes.ts";
import { GuidedLesson } from "./guided.ts";
import { LessonKey, LessonKeys } from "./key.ts";
import { lessonProps } from "./settings.ts";
import { Stories } from "./stories.ts";

const keyboard = loadKeyboard(Layout.EN_US);

// The letters are ABCDEFGHIJ, six of them are unlocked at first.
function makeWords(letters: string): string[] {
  const words = [];
  for (const a of letters) {
    for (const b of letters) {
      for (const c of letters) {
        words.push(a + b + c);
      }
    }
  }
  return words;
}

function setup(settings: Settings, words: string[], text = "Abba.") {
  const stories = new Stories(async () => ({ text }));
  const model = new FakePhoneticModel();
  const lesson = new AiLesson(settings, keyboard, model, words, stories);
  const lessonKeys = lesson.update(makeKeyStatsMap(lesson.letters, []));
  return { lesson, lessonKeys, stories };
}

test("count the letters needed for a story", () => {
  const { lesson, lessonKeys } = setup(new Settings(), makeWords("abcdefgh"));
  equal(lessonKeys.findIncludedKeys().length, 6); // 6 ** 3 = 216 words.
  deepEqual(lesson.countLetters(lessonKeys), { available: 6, needed: 8 });

  // The extra letters count too.
  for (const extra of [1, 2, 3]) {
    const { lesson, lessonKeys } = setup(
      new Settings().set(lessonProps.ai.extraLetters, extra),
      makeWords("abcdefgh"),
    );
    deepEqual(lesson.countLetters(lessonKeys), {
      available: 6 + extra,
      needed: Math.max(8, 6 + extra),
    });
  }
});

test("use only the unlocked letters, and the extra ones", () => {
  const words = makeWords("abcdefgh");
  const a = setup(new Settings(), words);
  const r1 = a.lesson.makeRequest(a.lessonKeys, LCG(1));
  equal(r1.letters, "abcdef");
  equal(r1.focus, "a");
  equal(r1.punctuation, false);
  equal(
    r1.words.every((word) => /^[a-f]+$/.test(word)),
    true,
  );
  const b = setup(new Settings().set(lessonProps.ai.extraLetters, 2), words);
  equal(b.lesson.makeRequest(b.lessonKeys, LCG(1)).letters, "abcdefgh");
});

test("generate from a story", async () => {
  const { lesson, lessonKeys } = setup(new Settings(), [], "Abba.");
  equal(lesson.generate(lessonKeys, LCG(1)), "...");
  await new Promise((resolve) => setTimeout(resolve, 0));
  deepEqual(lesson.generate(lessonKeys, LCG(1)), ["abba"]);
});

test("process the text", () => {
  const text = 'Abba, a "bad"\ncafé!';
  const a = setup(new Settings(), []);
  deepEqual(a.lesson.toLessonText(text, a.lessonKeys), ["abba a bad cafe"]);
  const b = setup(
    new Settings()
      .set(lessonProps.ai.lettersOnly, false)
      .set(lessonProps.ai.lowercase, false),
    [],
  );
  deepEqual(b.lesson.toLessonText(text, b.lessonKeys), ['Abba, a "bad" cafe!']);
});

test("mark the locked letters", () => {
  const { lesson, lessonKeys } = setup(
    new Settings().set(lessonProps.ai.extraLetters, 2),
    [],
  );
  deepEqual(lesson.toLessonText("Bad hag.", lessonKeys), [
    "bad ",
    { text: "h", cls: "locked" },
    "a",
    { text: "g", cls: "locked" },
  ]);
});

test("replace the accented letters that are locked", () => {
  const keyboard = loadKeyboard(Layout.FR_FR);
  const letters = [..."eaoé"].map(
    (c, i) => new Letter(c.codePointAt(0)!, 9 - i),
  );
  for (const [unlocked, expected] of [
    ["eao", ["ete a coeur"]],
    ["eaoé", ["été a coeur"]],
  ] as const) {
    const settings = new Settings().set(lessonProps.ai.plainAccents, true);
    const model = new FakePhoneticModel();
    const stories = new Stories(async () => ({ text: "" }));
    const lesson = new AiLesson(settings, keyboard, model, [], stories);
    const lessonKeys = new LessonKeys(
      letters.map((letter) => {
        const key = new LessonKey({
          letter,
          samples: [],
          timeToType: null,
          bestTimeToType: null,
          confidence: null,
          bestConfidence: null,
        });
        return unlocked.includes(letter.toString()) ? key.asIncluded() : key;
      }),
    );
    deepEqual(lesson.toLessonText("Été, à cœur", lessonKeys), expected);
  }
});

test("do not lock a letter again when another one gets slower", () => {
  const settings = new Settings().set(lessonProps.guided.recoverKeys, true);
  const model = new FakePhoneticModel();
  const stats = fakeKeyStatsMap(
    settings,
    model.letters.map((letter, index) =>
      index < 5
        ? [letter, 1, 1]
        : index === 5
          ? [letter, 0.98, 1.03]
          : index === 6
            ? [letter, 0.9, 0.9]
            : [letter, null, null],
    ),
  );
  const guided = new GuidedLesson(settings, keyboard, model, []);
  equal(printLessonKeys(guided.update(stats)), "ABCDE[F]");
  const { lesson } = setup(settings, []);
  equal(printLessonKeys(lesson.update(stats)), "ABCDEF[G]");
});
