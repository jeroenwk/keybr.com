import { test } from "node:test";
import { Layout, loadKeyboard } from "@keybr/keyboard";
import { CustomTextLesson, lessonProps, LessonType } from "@keybr/lesson";
import { FakePhoneticModel } from "@keybr/phonetic-model";
import {
  type KeyResets,
  type KeyStats,
  makeKeyStatsMap,
  type Result,
  ResultFaker,
} from "@keybr/result";
import { FakeSettingsContext, Settings, useSettings } from "@keybr/settings";
import { fireEvent, render, waitFor } from "@testing-library/react";
import { equal, isFalse } from "rich-assert";
import { type Progress } from "./state/index.ts";
import { useProgress } from "./useProgress.ts";

const faker = new ResultFaker();

const results = faker.nextResultList(10);

function makeSettings(): Settings {
  return new Settings()
    .set(lessonProps.type, LessonType.CUSTOM)
    .set(lessonProps.customText.content, "abcdefghij");
}

const lesson = new CustomTextLesson(
  makeSettings(),
  loadKeyboard(Layout.EN_US),
  new FakePhoneticModel(),
);

/** How many letters have statistics, or -1 while they are being loaded. */
const countWithSamples = ({ samples }: KeyStats): boolean => samples.length > 0;
const shown = (progress: Progress | null): number =>
  progress == null
    ? -1
    : [...progress.keyStatsMap].filter(countWithSamples).length;

const allLetters = String(
  [...makeKeyStatsMap(lesson.letters, lesson.filter(results))].filter(
    countWithSamples,
  ).length,
);

function Probe({
  results,
  keyResets,
}: {
  readonly results: readonly Result[];
  readonly keyResets: KeyResets;
}) {
  const [progress] = useProgress(lesson, results, keyResets);
  return <span title="letters">{shown(progress)}</span>;
}

function ChangeSettings() {
  const { updateSettings } = useSettings();
  return (
    <button
      title="change"
      onClick={() => {
        updateSettings(makeSettings());
      }}
    />
  );
}

test("the statistics are loaded before a new progress is used", async () => {
  const r = render(
    <FakeSettingsContext initialSettings={makeSettings()}>
      <Probe results={results} keyResets={{}} />
      <ChangeSettings />
    </FakeSettingsContext>,
  );

  equal(r.getByTitle("letters").textContent, "-1");
  await waitFor(() => {
    equal(r.getByTitle("letters").textContent, allLetters);
  });

  // Other settings make a new progress. A lesson is made from its
  // statistics, so it is not used before they are loaded.
  fireEvent.click(r.getByTitle("change"));
  isFalse(r.getByTitle("letters").textContent === "0");
  await waitFor(() => {
    equal(r.getByTitle("letters").textContent, allLetters);
  });

  r.unmount();
});

test("a letter reset makes a new progress, which counts from the reset", async () => {
  const resets: KeyResets = {
    [Layout.EN_US.family]: Object.fromEntries(
      FakePhoneticModel.letters.map(({ codePoint }) => [codePoint, Infinity]),
    ),
  };
  const page = (keyResets: KeyResets) => (
    <FakeSettingsContext initialSettings={makeSettings()}>
      <Probe results={results} keyResets={keyResets} />
    </FakeSettingsContext>
  );
  const r = render(page({}));
  await waitFor(() => {
    equal(r.getByTitle("letters").textContent, allLetters);
  });

  r.rerender(page(resets));
  equal(r.getByTitle("letters").textContent, "-1");
  await waitFor(() => {
    equal(r.getByTitle("letters").textContent, "0");
  });

  r.unmount();
});
