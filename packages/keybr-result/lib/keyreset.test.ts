import { test } from "node:test";
import { Layout } from "@keybr/keyboard";
import { Letter } from "@keybr/phonetic-model";
import { Histogram } from "@keybr/textinput";
import { deepEqual, equal, isTrue } from "rich-assert";
import { ResultFaker } from "./fake.tsx";
import { applyKeyResets, type KeyResets, resetTime } from "./keyreset.ts";
import { makeKeyStatsMap } from "./keystats.ts";

const faker = new ResultFaker();

const qwerty = Layout.EN_US.family;
const a = 0x0061;
const b = 0x0062;
const c = 0x0063;

const histogram = new Histogram([
  { codePoint: a, hitCount: 11, missCount: 1, timeToType: 111 },
  { codePoint: b, hitCount: 22, missCount: 2, timeToType: 222 },
  { codePoint: c, hitCount: 33, missCount: 3, timeToType: 333 },
]);

test("the data of a letter is emptied in the lessons typed before its reset", () => {
  const before = faker.nextResult({ histogram, timeStamp: 1000 });
  const after = faker.nextResult({ histogram, timeStamp: 3000 });
  const resets: KeyResets = { [qwerty]: { [a]: 2000 } };

  const emptied = applyKeyResets(before, resets);
  isTrue(emptied !== before);
  deepEqual(emptied.histogram.get(a), {
    codePoint: a,
    hitCount: 0,
    missCount: 0,
    timeToType: 0,
  });
  // The other letters keep their data.
  deepEqual(emptied.histogram.get(b), before.histogram.get(b));
  deepEqual(emptied.histogram.get(c), before.histogram.get(c));
  // The lesson keeps its own numbers: it stays valid, and it counts as much
  // for the history and the high scores as it did.
  equal(emptied.validate(), before.validate());
  for (const field of [
    "timeStamp",
    "length",
    "time",
    "errors",
    "complexity",
    "speed",
    "accuracy",
    "score",
  ] as const) {
    equal(emptied[field], before[field], field);
  }

  // Typed after the reset: it counts for the letter.
  equal(applyKeyResets(after, resets), after);
});

test("nothing to change gives the lesson itself", () => {
  const result = faker.nextResult({ histogram, timeStamp: 1000 });
  // Another layout family.
  equal(applyKeyResets(result, { dvorak: { [a]: 2000 } }), result);
  // Another letter.
  equal(applyKeyResets(result, { [qwerty]: { [0x007a]: 2000 } }), result);
  // The letter was emptied already.
  const resets: KeyResets = { [qwerty]: { [a]: 2000 } };
  const emptied = applyKeyResets(result, resets);
  isTrue(emptied !== result);
  equal(applyKeyResets(emptied, resets), emptied);
});

test("the statistics of the letter come from the lessons after the reset only", () => {
  const letter = new Letter(a, 1, "A");
  const resets: KeyResets = { [qwerty]: { [a]: 2000 } };
  const lessons = [
    applyKeyResets(
      faker.nextResult({ layout: Layout.EN_US, histogram, timeStamp: 1000 }),
      resets,
    ),
    faker.nextResult({ layout: Layout.EN_US, histogram, timeStamp: 3000 }),
  ];

  const stats = makeKeyStatsMap([letter], lessons).get(letter);
  equal(stats.samples.length, 1);
  equal(stats.samples[0].timeStamp, 3000);
});

test("the time of a reset comes after the lessons there are", () => {
  // The time of a lesson is stored in whole seconds.
  equal(resetTime(1000), 1000);
  equal(resetTime(1001), 2000);
  // A lesson typed at 1999 is stored as 2000: it is before a reset at 2001.
  const lesson = faker.nextResult({
    layout: Layout.EN_US,
    histogram,
    timeStamp: 2000,
  });
  const emptied = applyKeyResets(lesson, {
    [qwerty]: { [a]: resetTime(2001) },
  });
  isTrue(emptied !== lesson);
});
