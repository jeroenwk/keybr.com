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
  deepEqual(lesson.countLetters(lessonKeys), { unlocked: 6, needed: 8 });

  // The letters "GHIJ" are 18% of an ordinary text.
  for (const [maxLocked, needed] of [
    [0.01, 8],
    [0.05, 7],
    [0.1, 6],
    [0.5, 6],
  ]) {
    const { lesson, lessonKeys } = setup(
      new Settings().set(lessonProps.ai.maxLocked, maxLocked),
      makeWords("abcdefgh"),
    );
    deepEqual(lesson.countLetters(lessonKeys), { unlocked: 6, needed });
  }
});

test("make a request", () => {
  const { lesson, lessonKeys } = setup(
    new Settings()
      .set(lessonProps.ai.maxLocked, 0.1)
      .set(lessonProps.ai.age, 8)
      .set(lessonProps.ai.themes, ["fable", "science"]),
    makeWords("abcdefgh"),
  );
  const request = lesson.makeRequest(lessonKeys, LCG(1));
  equal(request.letters, "abcdef");
  equal(request.locked, "ghij");
  equal(request.maxLocked, 0.1);
  equal(request.age, 8);
  deepEqual(request.themes, ["fable", "science"]);
  equal(request.focus, "a");
  equal(request.punctuation, false);
  equal(
    request.words.every((word) => /^[a-f]+$/.test(word)),
    true,
  );
  deepEqual(
    setup(new Settings(), []).lesson.settings.get(lessonProps.ai.themes),
    [],
  );
});

test("generate from a story", async () => {
  const { lesson, lessonKeys } = setup(new Settings(), [], "Abba.");
  lesson.generate(lessonKeys, LCG(1));
  await new Promise((resolve) => setTimeout(resolve, 0));
  deepEqual(lesson.generate(lessonKeys, LCG(1)), ["abba"]);
});

test("generate a guided lesson until there is a story", async () => {
  const settings = new Settings();
  const words = makeWords("abcdef");
  const { lesson, lessonKeys } = setup(settings, words, "Abba.");
  const model = new FakePhoneticModel();
  const guided = new GuidedLesson(settings, keyboard, model, words);
  const text = lesson.generate(lessonKeys, LCG(1));
  equal(typeof text === "string" && text.length > 50, true);
  // The same kind of text, with other random numbers.
  equal(
    /^[a-f ]+$/.test(String(text)),
    /^[a-f ]+$/.test(String(guided.generate(lessonKeys, LCG(1)))),
  );
  deepEqual(lesson.sentenceEnds, []);
  deepEqual(lesson.clauseEnds, []);
  await new Promise((resolve) => setTimeout(resolve, 0));
  lesson.advance();
  deepEqual(lesson.generate(lessonKeys, LCG(1)), ["abba"]);
  deepEqual(lesson.sentenceEnds, [4]);
});

test("process the text", () => {
  const text = 'Abba, a "bad"\ncafe!';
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
  const { lesson, lessonKeys } = setup(new Settings(), []);
  deepEqual(lesson.toLessonText("Bad hag, ox.", lessonKeys), [
    "bad ",
    { text: "h", cls: "locked" },
    "a",
    { text: "g", cls: "locked" },
    " ",
    { text: "ox", cls: "locked" },
  ]);
});

test("replace the accented letters that are locked", () => {
  const keyboard = loadKeyboard(Layout.FR_FR);
  const letters = [..."eaotcuré"].map(
    (c, i) => new Letter(c.codePointAt(0)!, 9 - i),
  );
  for (const [unlocked, expected] of [
    ["eaotcur", ["ete a coeur"]],
    ["eaotcuré", ["été a coeur"]],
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

test("find the sentences", async () => {
  const story = 'Abba, a bad face. Add "a" bed!\n...';
  for (const [settings, text, ends] of [
    [new Settings(), "abba a bad face add a bed", [15, 25]],
    [
      new Settings().set(lessonProps.ai.lettersOnly, false),
      'abba, a bad face. add "a" bed! ...',
      [17, 30, 34],
    ],
  ] as const) {
    const on = settings.set(lessonProps.highlightSentence, true);
    const { lesson, lessonKeys } = setup(on, [], story);
    lesson.generate(lessonKeys, LCG(1));
    await new Promise((resolve) => setTimeout(resolve, 0));
    deepEqual(lesson.generate(lessonKeys, LCG(1)), [text]);
    deepEqual(lesson.sentenceEnds, ends);
  }
  deepEqual(setup(new Settings(), []).lesson.sentenceEnds, []);
});

test("find the clauses", async () => {
  const story = "Abba, a bad face; add a bed. Fade: bad.";
  for (const [settings, ends] of [
    [new Settings(), [4, 15, 25, 30, 34]],
    [new Settings().set(lessonProps.highlightClause, false), []],
    [new Settings().set(lessonProps.highlightSentence, false), []],
  ] as const) {
    const { lesson, lessonKeys } = setup(settings, [], story);
    lesson.generate(lessonKeys, LCG(1));
    await new Promise((resolve) => setTimeout(resolve, 0));
    deepEqual(lesson.generate(lessonKeys, LCG(1)), [
      "abba a bad face add a bed fade bad",
    ]);
    deepEqual(lesson.clauseEnds, ends);
  }
});

test("type a long story in several lessons", async () => {
  const settings = new Settings().set(lessonProps.ai.lessonSize, 10);
  const story =
    "Abba add a bad face. Dad add a bed. Ace fed a cab. Bead. " +
    "Dad faced a bad deaf cab.";
  const { lesson, lessonKeys } = setup(settings, [], story);
  lesson.generate(lessonKeys, LCG(1));
  await new Promise((resolve) => setTimeout(resolve, 0));
  const first = "abba add a bad face dad add a bed ace fed a cab";
  deepEqual(lesson.generate(lessonKeys, LCG(1)), [first]);
  deepEqual(lesson.sentenceEnds, [19, 33, 47]);
  // The same part until it is typed.
  deepEqual(lesson.generate(lessonKeys, LCG(1)), [first]);
  lesson.advance();
  deepEqual(lesson.generate(lessonKeys, LCG(1)), [
    "bead dad faced a bad deaf cab",
  ]);
  deepEqual(lesson.sentenceEnds, [4, 29]);
});
