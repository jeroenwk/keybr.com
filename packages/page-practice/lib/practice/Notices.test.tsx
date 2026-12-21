import { test } from "node:test";
import { FakeIntlProvider } from "@keybr/intl";
import { Layout, loadKeyboard } from "@keybr/keyboard";
import { AiLesson, Stories, type Story } from "@keybr/lesson";
import { FakePhoneticModel } from "@keybr/phonetic-model";
import { LCG } from "@keybr/rand";
import { makeKeyStatsMap } from "@keybr/result";
import { Settings } from "@keybr/settings";
import { act, fireEvent, render } from "@testing-library/react";
import { equal, includes } from "rich-assert";
import { Notices } from "./Notices.tsx";

function setup(builtIn: Story | null) {
  const calls: PromiseWithResolvers<Story>[] = [];
  const stories = new Stories(
    () => {
      const call = Promise.withResolvers<Story>();
      calls.push(call);
      return call.promise;
    },
    () => builtIn,
  );
  const lesson = new AiLesson(
    new Settings(),
    loadKeyboard(Layout.EN_US),
    new FakePhoneticModel(),
    ["abba"],
    stories,
  );
  const next = () => {
    lesson.advance();
    lesson.generate(lesson.update(makeKeyStatsMap(lesson.letters, [])), LCG(1));
  };
  next();
  const r = render(
    <FakeIntlProvider>
      <Notices freePractice={false} aiLesson={lesson} />
    </FakeIntlProvider>,
  );
  const text = () => r.container.textContent!;
  return { calls, next, r, text };
}

test("tell why the lesson is a guided one", async () => {
  const { calls, next, r, text } = setup(null);
  await act(async () => {});
  includes(text(), "is being written");
  await act(async () => {
    calls[0].reject(new Error("No API key"));
  });
  includes(text(), "No API key");
  fireEvent.click(r.getByText("Retry"));
  await act(async () => {});
  includes(text(), "is being written");
  await act(async () => {
    calls[1].resolve({ text: "Abba." });
  });
  includes(text(), "comes after this lesson");
  await act(async () => {
    next();
  });
  equal(text(), "");
  r.unmount();
});

test("tell only the errors with a built-in story", async () => {
  const { calls, r, text } = setup({ text: "Abba." });
  await act(async () => {});
  equal(text(), "");
  await act(async () => {
    calls[0].reject(new Error("No API key"));
  });
  includes(text(), "No API key");
  r.unmount();
});
