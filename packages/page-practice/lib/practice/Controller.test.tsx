import { test } from "node:test";
import { FakeIntlProvider } from "@keybr/intl";
import { KeyboardProvider, Layout, loadKeyboard } from "@keybr/keyboard";
import { CustomTextLesson, lessonProps, LessonType } from "@keybr/lesson";
import { FakePhoneticModel } from "@keybr/phonetic-model";
import { type Result } from "@keybr/result";
import { FakeSettingsContext, Settings } from "@keybr/settings";
import { act, fireEvent, render } from "@testing-library/react";
import { equal, isNotNull, isNull } from "rich-assert";
import { Controller } from "./Controller.tsx";
import { Progress } from "./state/index.ts";

test("free practice does not report results", async () => {
  const settings = new Settings()
    .set(lessonProps.type, LessonType.CUSTOM)
    .set(lessonProps.customText.content, "abc");
  const lesson = new CustomTextLesson(
    settings,
    loadKeyboard(Layout.EN_US),
    new FakePhoneticModel(),
  );
  const results: Result[] = [];
  const progress = new Progress(settings, lesson);
  const ui = (
    <FakeIntlProvider>
      <FakeSettingsContext initialSettings={settings}>
        <KeyboardProvider>
          <Controller
            progress={progress}
            onResult={(result) => {
              results.push(result);
            }}
          />
        </KeyboardProvider>
      </FakeSettingsContext>
    </FakeIntlProvider>
  );
  const notice = "your results are not saved.";
  let r = render(ui);

  const typeLesson = async () => {
    const input = r.container.querySelector("textarea")!;
    act(() => {
      input.focus();
    });
    let timeStamp = 1000;
    const { length } = results;
    // The text is repeated up to the lesson length.
    for (let i = 0; i < 1000 && results.length === length; i++) {
      const data = " abc"[i % 4 === 3 ? 0 : (i % 4) + 1];
      const event = new InputEvent("input", {
        inputType: "insertText",
        data,
        bubbles: true,
      });
      Object.defineProperty(event, "timeStamp", { value: (timeStamp += 100) });
      fireEvent(input, event);
    }
  };

  isNull(r.queryByText(notice, { exact: false }));
  await typeLesson();
  equal(results.length, 1);

  fireEvent.click(r.getByTitle("Start free practice", { exact: false }));
  isNotNull(r.queryByText(notice, { exact: false }));
  await typeLesson();
  equal(results.length, 1);

  // Still on after a visit to the settings.
  r.unmount();
  r = render(ui);
  isNotNull(r.queryByText(notice, { exact: false }));

  fireEvent.click(r.getByTitle("Stop free practice", { exact: false }));
  isNull(r.queryByText(notice, { exact: false }));
  await typeLesson();
  equal(results.length, 2);

  r.unmount();
});
