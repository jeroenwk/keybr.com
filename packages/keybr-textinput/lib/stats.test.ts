import { test } from "node:test";
import { deepEqual, equal } from "rich-assert";
import { Histogram } from "./histogram.ts";
import { makeStats } from "./stats.ts";

const A = /* "a" */ 0x0061;
const B = /* "b" */ 0x0062;
const C = /* "c" */ 0x0063;
const X = /* "x" */ 0x0078;
const Space = /* SPACE */ 0x0020;

test("compute stats", () => {
  const stats = makeStats([
    { timeStamp: 100.1, codePoint: X, timeToType: 900.1, typo: false }, // Trigger is ignored.
    { timeStamp: 200.1, codePoint: A, timeToType: 100.1, typo: false },
    { timeStamp: 300.1, codePoint: B, timeToType: 100.1, typo: false },
    { timeStamp: 400.1, codePoint: C, timeToType: 100.1, typo: false },
    { timeStamp: 500.2, codePoint: Space, timeToType: 100.1, typo: true },
  ]);

  deepEqual(stats, {
    time: 400,
    speed: 750,
    length: 5,
    errors: 1,
    accuracy: 0.8,
    histogram: new Histogram([
      { codePoint: Space, hitCount: 1, missCount: 1, timeToType: 0 },
      { codePoint: A, hitCount: 1, missCount: 0, timeToType: 100 },
      { codePoint: B, hitCount: 1, missCount: 0, timeToType: 100 },
      { codePoint: C, hitCount: 1, missCount: 0, timeToType: 100 },
    ]),
  });
});

test("compute accuracy", () => {
  equal(makeStats([]).accuracy, 0);

  equal(
    makeStats([
      { timeStamp: 100, codePoint: X, timeToType: 900, typo: true }, // Trigger is ignored.
      { timeStamp: 200, codePoint: A, timeToType: 100, typo: true },
      { timeStamp: 300, codePoint: B, timeToType: 100, typo: true },
      { timeStamp: 400, codePoint: C, timeToType: 100, typo: true },
    ]).accuracy,
    0,
  );

  equal(
    makeStats([
      { timeStamp: 100, codePoint: X, timeToType: 900, typo: false }, // Trigger is ignored.
      { timeStamp: 200, codePoint: A, timeToType: 100, typo: false },
      { timeStamp: 300, codePoint: B, timeToType: 100, typo: true },
      { timeStamp: 400, codePoint: C, timeToType: 100, typo: true },
    ]).accuracy,
    0.5,
  );

  equal(
    makeStats([
      { timeStamp: 100, codePoint: X, timeToType: 900, typo: false }, // Trigger is ignored.
      { timeStamp: 200, codePoint: A, timeToType: 100, typo: false },
      { timeStamp: 300, codePoint: B, timeToType: 100, typo: false },
      { timeStamp: 400, codePoint: C, timeToType: 100, typo: false },
    ]).accuracy,
    1,
  );
});

test("compute stats without the steps which are not measured", () => {
  const steps = [
    { timeStamp: 100, codePoint: X, timeToType: 900, typo: false }, // Trigger is ignored.
    { timeStamp: 200, codePoint: A, timeToType: 100, typo: false },
    { timeStamp: 1500, codePoint: B, timeToType: 1300, typo: true }, // Not measured.
    { timeStamp: 1600, codePoint: C, timeToType: 100, typo: false },
    { timeStamp: 1700, codePoint: Space, timeToType: 100, typo: true },
  ];

  // No length, no errors, no samples, and no time for the step at index 2.
  deepEqual(
    makeStats(steps, (index) => index !== 2),
    {
      time: 300, // 1700 - 100 - 1300
      speed: 800,
      length: 4,
      errors: 1,
      accuracy: 0.75,
      histogram: new Histogram([
        { codePoint: Space, hitCount: 1, missCount: 1, timeToType: 0 },
        { codePoint: A, hitCount: 1, missCount: 0, timeToType: 100 },
        { codePoint: C, hitCount: 1, missCount: 0, timeToType: 100 },
      ]),
    },
  );

  // Time spent outside of the measured steps was not in the total anyway.
  equal(makeStats(steps, (index) => index > 0).time, 1500);

  // Nothing left to measure.
  deepEqual(
    makeStats(steps, () => false),
    {
      time: 0,
      speed: 0,
      length: 0,
      errors: 0,
      accuracy: 0,
      histogram: new Histogram([]),
    },
  );
});
