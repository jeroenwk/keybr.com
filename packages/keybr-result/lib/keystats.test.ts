import { test } from "node:test";
import { Layout } from "@keybr/keyboard";
import { Letter } from "@keybr/phonetic-model";
import { Histogram } from "@keybr/textinput";
import { deepEqual } from "rich-assert";
import { ResultFaker } from "./fake.tsx";
import {
  type KeyStats,
  makeKeyStatsMap,
  MutableKeyStatsMap,
} from "./keystats.ts";

test("compute key stats", () => {
  const faker = new ResultFaker();
  const l1 = new Letter(0x0061, 1, "A");
  const l2 = new Letter(0x0062, 1, "B");
  const r1 = faker.nextResult({
    histogram: new Histogram([
      {
        codePoint: l1.codePoint,
        hitCount: 1,
        missCount: 0,
        timeToType: 500,
      },
    ]),
  });
  const r2 = faker.nextResult({
    histogram: new Histogram([
      {
        codePoint: l2.codePoint,
        hitCount: 1,
        missCount: 0,
        timeToType: 200,
      },
    ]),
  });
  const r3 = faker.nextResult({
    histogram: new Histogram([
      {
        codePoint: l1.codePoint,
        hitCount: 1,
        missCount: 0,
        timeToType: 100,
      },
    ]),
  });

  const keyStatsMap = new MutableKeyStatsMap([l1, l2]);

  deepEqual(keyStatsMap.copy().get(l1), {
    letter: l1,
    samples: [],
    timeToType: null,
    bestTimeToType: null,
  });

  keyStatsMap.append(r1);

  deepEqual(keyStatsMap.copy().get(l1), {
    letter: l1,
    samples: [
      {
        index: 0,
        timeStamp: r1.timeStamp,
        hitCount: 1,
        missCount: 0,
        timeToType: 500,
        filteredTimeToType: 500,
      },
    ],
    timeToType: 500,
    bestTimeToType: 500,
  });

  keyStatsMap.append(r2);
  keyStatsMap.append(r3);

  deepEqual(keyStatsMap.copy().get(l1), {
    letter: l1,
    samples: [
      {
        index: 0,
        timeStamp: r1.timeStamp,
        hitCount: 1,
        missCount: 0,
        timeToType: 500,
        filteredTimeToType: 500,
      },
      {
        index: 2,
        timeStamp: r3.timeStamp,
        hitCount: 1,
        missCount: 0,
        timeToType: 100,
        filteredTimeToType: 460,
      },
    ],
    timeToType: 460,
    bestTimeToType: 460,
  });

  deepEqual(keyStatsMap.copy().get(l2), {
    letter: l2,
    samples: [
      {
        index: 1,
        timeStamp: r2.timeStamp,
        hitCount: 1,
        missCount: 0,
        timeToType: 200,
        filteredTimeToType: 200,
      },
    ],
    timeToType: 200,
    bestTimeToType: 200,
  });
});

test("lessons typed before a letter was reset do not count for it", () => {
  const faker = new ResultFaker();
  const l1 = new Letter(0x0061, 1, "A");
  const l2 = new Letter(0x0062, 1, "B");
  const histogram = new Histogram([
    { codePoint: l1.codePoint, hitCount: 1, missCount: 0, timeToType: 500 },
    { codePoint: l2.codePoint, hitCount: 1, missCount: 0, timeToType: 500 },
  ]);
  const before = faker.nextResult({ timeStamp: 1000, histogram });
  const after = faker.nextResult({ timeStamp: 3000, histogram });
  const otherLayout = faker.nextResult({
    layout: Layout.EN_DVORAK, // Another layout family.
    timeStamp: 1000,
    histogram,
  });
  const samplesOf = (keyStats: KeyStats) =>
    keyStats.samples.map(({ index, timeStamp }) => [index, timeStamp]);

  // The statistics of l1 were reset at 2000, on the QWERTY layouts.
  const map = makeKeyStatsMap([l1, l2], [before, after, otherLayout], {
    qwerty: { [l1.codePoint]: 2000 },
  });

  deepEqual(samplesOf(map.get(l1)), [
    [1, 3000],
    [2, 1000],
  ]);
  deepEqual(samplesOf(map.get(l2)), [
    [0, 1000],
    [1, 3000],
    [2, 1000],
  ]);

  // Without a reset, every lesson counts.
  deepEqual(samplesOf(makeKeyStatsMap([l1], [before, after]).get(l1)), [
    [0, 1000],
    [1, 3000],
  ]);
});
