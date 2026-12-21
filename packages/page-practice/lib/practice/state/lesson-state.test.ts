import { test } from "node:test";
import { type Keyboard, Layout, loadKeyboard } from "@keybr/keyboard";
import {
  CustomTextLesson,
  Lesson,
  LessonKeys,
  lessonProps,
  Target,
} from "@keybr/lesson";
import { FakePhoneticModel, type PhoneticModel } from "@keybr/phonetic-model";
import { type KeyStatsMap, type Result } from "@keybr/result";
import { Settings } from "@keybr/settings";
import { lockedClass, type StyledText } from "@keybr/textinput";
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

test("locked letters are typed, but not measured", () => {
  const settings = new Settings();
  // A lesson of which the third letter is locked, as in AI stories.
  class LessonWithLockedLetter extends Lesson {
    constructor(settings: Settings, keyboard: Keyboard, model: PhoneticModel) {
      super(settings, keyboard, model);
    }

    override get letters() {
      return this.model.letters;
    }

    override update(keyStatsMap: KeyStatsMap) {
      return LessonKeys.includeAll(keyStatsMap, new Target(this.settings));
    }

    override generate(): StyledText {
      return ["ab ", { text: "c", cls: lockedClass }, " de"];
    }
  }
  const lesson = new LessonWithLockedLetter(
    settings,
    loadKeyboard(Layout.EN_US),
    new FakePhoneticModel(),
  );
  const results: Result[] = [];
  const state = new LessonState(new Progress(settings, lesson), (value) => {
    results.push(value);
  });
  let timeStamp = 1000;
  for (const codePoint of [...state.suffix]) {
    state.onInput({
      type: "input",
      timeStamp: (timeStamp += 100),
      inputType: "appendChar",
      codePoint,
      timeToType: 100,
    });
  }

  // The locked letter counts for nothing: not as a typed letter, not in the
  // time, and it gives no samples.
  equal(results.length, 1);
  const [result] = results;
  equal(result.length, 6);
  equal(result.errors, 0);
  equal(result.time, 500);
  isFalse(result.histogram.has(/* "c" */ 0x0063));
  equal(result.histogram.complexity, 4); // b, space, d, e.
});
