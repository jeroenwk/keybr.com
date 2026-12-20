import { test } from "node:test";
import { Layout, loadKeyboard } from "@keybr/keyboard";
import { CustomTextLesson, lessonProps } from "@keybr/lesson";
import { FakePhoneticModel } from "@keybr/phonetic-model";
import { Settings } from "@keybr/settings";
import { equal, isFalse, isTrue } from "rich-assert";
import { LessonState } from "./lesson-state.ts";
import { Progress } from "./progress.ts";

test("chronometer", () => {
  const settings = new Settings().set(
    lessonProps.customText.content,
    "abcdefghij",
  );
  const lesson = new CustomTextLesson(
    settings,
    loadKeyboard(Layout.EN_US),
    new FakePhoneticModel(),
  );
  let results = 0;
  const state = new LessonState(new Progress(settings, lesson), () => {
    results += 1;
  });
  const { chronometer } = state;
  const type = (codePoint: number, timeStamp: number) => {
    state.onInput({
      type: "input",
      timeStamp,
      inputType: "appendChar",
      codePoint,
      timeToType: 100,
    });
  };

  isFalse(chronometer.running);

  // Start over.
  type(state.suffix[0], 1000);
  isTrue(chronometer.running);
  state.resetLesson();
  isFalse(chronometer.running);
  equal(chronometer.time, 0);

  // The whole lesson.
  let timeStamp = 5000;
  for (const codePoint of [...state.suffix]) {
    isFalse(results > 0);
    type(codePoint, (timeStamp += 100));
  }
  equal(results, 1);
  isFalse(chronometer.running);
  equal(chronometer.time, timeStamp - 5100);
});
