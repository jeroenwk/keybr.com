import { test } from "node:test";
import { FakeIntlProvider } from "@keybr/intl";
import { Layout, loadKeyboard } from "@keybr/keyboard";
import { AiLesson, Stories, type Story } from "@keybr/lesson";
import { FakePhoneticModel } from "@keybr/phonetic-model";
import { LCG } from "@keybr/rand";
import { makeKeyStatsMap } from "@keybr/result";
import { FakeSettingsContext, Settings } from "@keybr/settings";
import { flattenStyledText } from "@keybr/textinput";
import { act, fireEvent, render } from "@testing-library/react";
import { includes, isNotNull, isNull } from "rich-assert";
import { AiStoryGate } from "./AiStoryGate.tsx";

function setup(numWords: number) {
  const calls: ((story: Story | Error) => void)[] = [];
  const stories = makeStories(calls);
  return { ...show(stories, numWords), calls };
}

function makeStories(calls: ((story: Story | Error) => void)[]) {
  return new Stories(
    () =>
      new Promise((resolve, reject) => {
        calls.push((story) => {
          if (story instanceof Error) {
            reject(story);
          } else {
            resolve(story);
          }
        });
      }),
  );
}

function show(stories: Stories, numWords: number) {
  const settings = new Settings();
  const lesson = new AiLesson(
    settings,
    loadKeyboard(Layout.EN_US),
    new FakePhoneticModel(),
    new Array(numWords).fill("abba"),
    stories,
  );
  const keyStatsMap = makeKeyStatsMap(lesson.letters, []);
  const Typing = () =>
    flattenStyledText(lesson.generate(lesson.update(keyStatsMap), LCG(1)));
  const r = render(
    <FakeIntlProvider>
      <FakeSettingsContext initialSettings={settings}>
        <AiStoryGate lesson={lesson} keyStatsMap={keyStatsMap}>
          <Typing />
        </AiStoryGate>
      </FakeSettingsContext>
    </FakeIntlProvider>,
  );
  const text = () => r.container.textContent!;
  return { r, text };
}

test("wait for a story", async () => {
  const { calls, r, text } = setup(400);
  await act(async () => {});
  includes(text(), "is being written");
  await act(async () => {
    calls[0](new Error("No API key"));
  });
  includes(text(), "No API key");
  fireEvent.click(r.getByText("Retry"));
  await act(async () => {});
  includes(text(), "is being written");
  await act(async () => {
    calls[1]({ text: "Abba." });
  });
  includes(text(), "abba");
  isNull(r.queryByText("is being written", { exact: false }));
  r.unmount();
});

test("try again when shown again after an error", async () => {
  const calls: ((story: Story | Error) => void)[] = [];
  const stories = makeStories(calls);
  const first = show(stories, 400);
  await act(async () => {
    calls[0](new Error("No API key"));
  });
  includes(first.text(), "No API key");
  first.r.unmount(); // Gone to the settings to add the key.
  const second = show(stories, 400);
  await act(async () => {});
  includes(second.text(), "is being written");
  await act(async () => {
    calls[1]({ text: "Abba." });
  });
  includes(second.text(), "abba");
  second.r.unmount();
});

test("not enough letters", () => {
  const { calls, r, text } = setup(10);
  includes(text(), "You have 6 unlocked letters");
  isNotNull(r.queryByText("Guided lessons"));
  isNull(calls[0] ?? null);
  r.unmount();
});
