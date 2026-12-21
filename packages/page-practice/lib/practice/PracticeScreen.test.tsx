import { test } from "node:test";
import { FakeIntlProvider } from "@keybr/intl";
import { lessonProps, LessonType } from "@keybr/lesson";
import { FakePhoneticModel } from "@keybr/phonetic-model";
import { PhoneticModelLoader } from "@keybr/phonetic-model-loader";
import {
  FakeResultContext,
  type KeyResets,
  KeyResetsContext,
  ResultFaker,
} from "@keybr/result";
import { FakeSettingsContext, Settings } from "@keybr/settings";
import { PortalContainer } from "@keybr/widget";
import { fireEvent, render } from "@testing-library/react";
import { type ReactNode, useState } from "react";
import { equal, includes, isNotNull, isNull } from "rich-assert";
import { PracticeScreen } from "./PracticeScreen.tsx";

const faker = new ResultFaker();

test("render", async () => {
  PhoneticModelLoader.loader = FakePhoneticModel.loader;

  const r = render(
    <FakeIntlProvider>
      <FakeSettingsContext
        initialSettings={new Settings()
          .set(lessonProps.type, LessonType.CUSTOM)
          .set(lessonProps.customText.content, "abcdefghij")}
      >
        <FakeResultContext initialResults={faker.nextResultList(100)}>
          <PracticeScreen />
        </FakeResultContext>
      </FakeSettingsContext>
    </FakeIntlProvider>,
  );

  isNotNull(await r.findByTitle("Change lesson settings", { exact: false }));
  includes(r.container.textContent!, "abcdefghij");
  isNull(r.queryByText("Chronometer", { exact: false })); // Off by default.

  r.unmount();
});

test("show the chronometer", async () => {
  PhoneticModelLoader.loader = FakePhoneticModel.loader;

  const r = render(
    <FakeIntlProvider>
      <FakeSettingsContext
        initialSettings={new Settings()
          .set(lessonProps.type, LessonType.CUSTOM)
          .set(lessonProps.chronometer, true)}
      >
        <FakeResultContext initialResults={faker.nextResultList(100)}>
          <PracticeScreen />
        </FakeResultContext>
      </FakeSettingsContext>
    </FakeIntlProvider>,
  );

  isNotNull(await r.findByText("Chronometer", { exact: false }));
  isNotNull(r.queryByText("0:00.0"));

  r.unmount();
});

test("reset the statistics of a letter from its details", async (ctx) => {
  PhoneticModelLoader.loader = FakePhoneticModel.loader;
  ctx.mock.method(window, "confirm", () => true);
  const calls: [string, number][] = [];
  // The details of a letter open in a portal, which needs its container.
  const portal = document.createElement("div");
  portal.id = PortalContainer.id;
  document.body.appendChild(portal);
  ctx.after(() => {
    portal.remove();
  });
  const r = render(
    <FakeIntlProvider>
      <FakeSettingsContext
        initialSettings={new Settings()
          .set(lessonProps.type, LessonType.CUSTOM)
          .set(lessonProps.customText.content, "abcdefghij")}
      >
        <FakeResultContext initialResults={faker.nextResultList(10)}>
          <FakeKeyResets
            onReset={(family, codePoint) => {
              calls.push([family, codePoint]);
            }}
          >
            <PracticeScreen />
          </FakeKeyResets>
        </FakeResultContext>
      </FakeSettingsContext>
    </FakeIntlProvider>,
  );
  includes(
    (await r.findByTitle("Change lesson settings", { exact: false })) &&
      r.container.textContent!,
    "abcdefghij",
  );

  // The letter "a" has statistics: its details offer to reset them.
  const letterA = () => r.container.querySelector('[data-code-point="97"]')!;
  fireEvent.mouseOver(letterA());
  fireEvent.click(await r.findByText("Reset statistics"));

  // Reset for the layout family of the lesson.
  equal(calls.length, 1);
  equal(calls[0][0], "qwerty");
  equal(calls[0][1], 97);

  // The lesson is made again, and the letter has no statistics any more.
  includes(
    (await r.findByTitle("Change lesson settings", { exact: false })) &&
      r.container.textContent!,
    "abcdefghij",
  );
  fireEvent.mouseOver(letterA());
  isNotNull(await r.findByText("Not calibrated, need more samples."));
  isNull(r.queryByText("Reset statistics"));

  r.unmount();
});

/**
 * The resets of the letter statistics, as the result loader provides them:
 * a reset goes to the server (here `onReset`), and the page gets the resets.
 */
function FakeKeyResets({
  onReset,
  children,
}: {
  readonly onReset: (family: string, codePoint: number) => void;
  readonly children: ReactNode;
}) {
  const [keyResets, setKeyResets] = useState<KeyResets>({});
  return (
    <KeyResetsContext.Provider
      value={{
        keyResets,
        canResetKeyStats: true,
        resetKeyStats: async (family, codePoint) => {
          onReset(family, codePoint);
          setKeyResets({ [family]: { [codePoint]: Infinity } });
        },
      }}
    >
      {children}
    </KeyResetsContext.Provider>
  );
}
