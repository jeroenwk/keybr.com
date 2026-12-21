import { test } from "node:test";
import { FakeIntlProvider } from "@keybr/intl";
import { LessonKey } from "@keybr/lesson";
import { Letter } from "@keybr/phonetic-model";
import {
  generateKeySamples,
  KeyResetsContext,
  type KeyResetsContextProps,
} from "@keybr/result";
import { FakeSettingsContext } from "@keybr/settings";
import { fireEvent, render } from "@testing-library/react";
import { equal, isFalse, isNotNull, isNull } from "rich-assert";
import { KeyExtendedDetails } from "./KeyExtendedDetails.tsx";

const letter = new Letter(0x0061, 1, "A");

function makeLessonKey(sampleCount: number): LessonKey {
  const calibrated = sampleCount > 0;
  return new LessonKey({
    letter,
    samples: generateKeySamples(sampleCount),
    timeToType: calibrated ? 400 : null,
    bestTimeToType: calibrated ? 300 : null,
    confidence: calibrated ? 0.5 : null,
    bestConfidence: calibrated ? 0.8 : null,
  });
}

function renderDetails({
  sampleCount,
  canReset = true,
}: {
  readonly sampleCount: number;
  readonly canReset?: boolean;
}) {
  const lessonKey = makeLessonKey(sampleCount);
  const calls: [string, number][] = [];
  const value: KeyResetsContextProps = {
    keyResets: {},
    canResetKeyStats: canReset,
    resetKeyStats: async (family, codePoint) => {
      calls.push([family, codePoint]);
    },
  };
  const r = render(
    <FakeIntlProvider>
      <FakeSettingsContext>
        <KeyResetsContext.Provider value={value}>
          <KeyExtendedDetails lessonKey={lessonKey} keyStats={lessonKey} />
        </KeyResetsContext.Provider>
      </FakeSettingsContext>
    </FakeIntlProvider>,
  );
  return { ...r, calls };
}

test("no reset button for a letter without statistics", () => {
  const r = renderDetails({ sampleCount: 0 });

  isNull(r.queryByText("Reset statistics"));
  isNotNull(r.getByText(/Need more data/));

  r.unmount();
});

test("no reset button for a user who cannot reset", () => {
  const r = renderDetails({ sampleCount: 10, canReset: false });

  isNull(r.queryByText("Reset statistics"));

  r.unmount();
});

test("reset after confirmation, without taking the focus", async (ctx) => {
  const confirm = ctx.mock.method(window, "confirm", () => true);
  const r = renderDetails({ sampleCount: 10 });

  const button = r.getByText("Reset statistics");
  // The typing area keeps the focus.
  isFalse(fireEvent.mouseDown(button));
  fireEvent.click(button);

  equal(confirm.mock.callCount(), 1);
  equal(r.calls.length, 1);
  equal(r.calls[0][0], "qwerty"); // The layout family.
  equal(r.calls[0][1], letter.codePoint);

  r.unmount();
});

test("no reset without confirmation", async (ctx) => {
  const confirm = ctx.mock.method(window, "confirm", () => false);
  const r = renderDetails({ sampleCount: 10 });

  fireEvent.click(r.getByText("Reset statistics"));

  equal(confirm.mock.callCount(), 1);
  equal(r.calls.length, 0);

  r.unmount();
});
