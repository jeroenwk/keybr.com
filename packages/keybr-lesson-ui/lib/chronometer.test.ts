import { test } from "node:test";
import { equal, isFalse, isTrue } from "rich-assert";
import { Chronometer, formatChronometer } from "./chronometer.ts";

test("measure from the first to the last key", () => {
  const chronometer = new Chronometer();
  let updates = 0;
  const unsubscribe = chronometer.subscribe(() => {
    updates += 1;
  });

  chronometer.reset();
  equal(chronometer.time, 0);
  equal(updates, 0);

  chronometer.start(1000);
  chronometer.start(2000); // Already running.
  isTrue(chronometer.running);
  equal(updates, 1);

  chronometer.stop(14_400);
  isFalse(chronometer.running);
  equal(chronometer.time, 13_400);
  equal(updates, 2);

  // Keeps the last time until the next lesson starts.
  chronometer.reset();
  equal(chronometer.time, 13_400);

  chronometer.start(20_000);
  isTrue(chronometer.time < 1000);

  // An abandoned lesson.
  chronometer.reset();
  isFalse(chronometer.running);
  equal(chronometer.time, 0);

  unsubscribe();
  chronometer.start(30_000);
  equal(updates, 4);
});

test("format", () => {
  equal(formatChronometer(0), "0:00.0");
  equal(formatChronometer(999), "0:00.9");
  equal(formatChronometer(13_450), "0:13.4");
  equal(formatChronometer(65_300), "1:05.3");
  equal(formatChronometer(600_000), "10:00.0");
});
