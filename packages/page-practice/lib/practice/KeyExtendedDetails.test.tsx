import { test } from "node:test";
import { FakeIntlProvider } from "@keybr/intl";
import { keyboardProps, Layout } from "@keybr/keyboard";
import { LessonKey } from "@keybr/lesson";
import { type PageData, PageDataContext } from "@keybr/pages-shared";
import { Letter } from "@keybr/phonetic-model";
import {
  FakeResultContext,
  generateKeySamples,
  type Result,
  ResultFaker,
  useResults,
} from "@keybr/result";
import { FakeSettingsContext, Settings } from "@keybr/settings";
import { Histogram } from "@keybr/textinput";
import { fireEvent, render, waitFor } from "@testing-library/react";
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

/** The time to type of the letter in every lesson the page has. */
function Times() {
  const { results } = useResults();
  return (
    <span title="times">
      {results
        .map(
          (result) => result.histogram.get(letter.codePoint)?.timeToType ?? "-",
        )
        .join(",")}
    </span>
  );
}

/** Two lessons with the letter: one of the layout of the settings, one of another. */
const lessons = (() => {
  const faker = new ResultFaker();
  const histogram = (timeToType: number) =>
    new Histogram([
      { codePoint: 0x0061, hitCount: 10, missCount: 0, timeToType },
      { codePoint: 0x0062, hitCount: 10, missCount: 0, timeToType: 300 },
      { codePoint: 0x0063, hitCount: 10, missCount: 0, timeToType: 300 },
    ]);
  return [
    faker.nextResult({
      layout: Layout.EN_DVORAK,
      histogram: histogram(111),
    }),
    faker.nextResult({ layout: Layout.EN_US, histogram: histogram(222) }),
  ] as Result[];
})();

function renderDetails({
  sampleCount,
  signedIn = true,
  fails = false,
}: {
  readonly sampleCount: number;
  readonly signedIn?: boolean;
  readonly fails?: boolean;
}) {
  const lessonKey = makeLessonKey(sampleCount);
  const calls: [string, number][] = [];
  const remove = async (family: string, codePoint: number) => {
    calls.push([family, codePoint]);
    if (fails) {
      throw new Error("HTTP 500");
    }
  };
  const pageData = {
    publicUser: { id: signedIn ? "abc123" : null, name: "x" },
  } as unknown as PageData;
  const r = render(
    <FakeIntlProvider>
      <PageDataContext.Provider value={pageData}>
        <FakeSettingsContext
          initialSettings={new Settings().set(
            keyboardProps.layout,
            Layout.EN_DVORAK,
          )}
        >
          <FakeResultContext initialResults={lessons}>
            <KeyExtendedDetails
              lessonKey={lessonKey}
              keyStats={lessonKey}
              remove={remove}
            />
            <Times />
          </FakeResultContext>
        </FakeSettingsContext>
      </PageDataContext.Provider>
    </FakeIntlProvider>,
  );
  return { ...r, calls };
}

test("no button for a letter without statistics", () => {
  const r = renderDetails({ sampleCount: 0 });

  isNull(r.queryByText("Reset statistics"));
  isNotNull(r.getByText(/Need more data/));

  r.unmount();
});

test("no button for a user who is not signed in", () => {
  const r = renderDetails({ sampleCount: 10, signedIn: false });

  isNull(r.queryByText("Reset statistics"));

  r.unmount();
});

test("removes the data of the letter from the lessons, after confirmation", async (ctx) => {
  const confirm = ctx.mock.method(window, "confirm", () => true);
  const r = renderDetails({ sampleCount: 10 });
  equal(r.getByTitle("times").textContent, "111,222");

  const button = r.getByText("Reset statistics");
  // The typing area keeps the focus.
  isFalse(fireEvent.mouseDown(button));
  fireEvent.click(button);

  // For the layout family of the lesson.
  await waitFor(() => {
    equal(r.calls.length, 1);
  });
  equal(r.calls[0][0], "dvorak");
  equal(r.calls[0][1], letter.codePoint);
  // The lessons of this page lost the data of the letter, the others did not.
  await waitFor(() => {
    equal(r.getByTitle("times").textContent, "0,222");
  });
  equal(confirm.mock.callCount(), 1);

  r.unmount();
});

test("nothing changes without confirmation", async (ctx) => {
  const confirm = ctx.mock.method(window, "confirm", () => false);
  const r = renderDetails({ sampleCount: 10 });

  fireEvent.click(r.getByText("Reset statistics"));

  equal(confirm.mock.callCount(), 1);
  equal(r.calls.length, 0);
  equal(r.getByTitle("times").textContent, "111,222");

  r.unmount();
});

test("when the server cannot do it, the lessons of this page stay as they are", async (ctx) => {
  ctx.mock.method(window, "confirm", () => true);
  const r = renderDetails({ sampleCount: 10, fails: true });

  fireEvent.click(r.getByText("Reset statistics"));

  await waitFor(() => {
    equal(r.calls.length, 1);
  });
  equal(r.getByTitle("times").textContent, "111,222");

  r.unmount();
});
