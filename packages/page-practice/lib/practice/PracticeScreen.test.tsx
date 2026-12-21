import { test } from "node:test";
import { fakeAdapter, Recorder } from "@fastr/fetch";
import { FakeIntlProvider } from "@keybr/intl";
import { lessonProps, LessonType } from "@keybr/lesson";
import { type PageData, PageDataContext } from "@keybr/pages-shared";
import { FakePhoneticModel } from "@keybr/phonetic-model";
import { PhoneticModelLoader } from "@keybr/phonetic-model-loader";
import { FakeResultContext, ResultFaker } from "@keybr/result";
import { FakeSettingsContext, Settings } from "@keybr/settings";
import { PortalContainer } from "@keybr/widget";
import { fireEvent, render, waitFor } from "@testing-library/react";
import { deepEqual, equal, includes, isNotNull, isNull } from "rich-assert";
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

test("remove the statistics of a letter from its details", async (ctx) => {
  PhoneticModelLoader.loader = FakePhoneticModel.loader;
  ctx.mock.method(window, "confirm", () => true);
  // What goes to the server.
  const recorder = new Recorder();
  fakeAdapter.on
    .POST("/_/sync/key-resets")
    .replyWith("{}", { status: 200 }, recorder);
  // The details of a letter open in a portal, which needs its container.
  const portal = document.createElement("div");
  portal.id = PortalContainer.id;
  document.body.appendChild(portal);
  ctx.after(() => {
    portal.remove();
  });
  const pageData = { publicUser: { id: "abc123", name: "x" } } as PageData;
  const r = render(
    <FakeIntlProvider>
      <PageDataContext.Provider value={pageData}>
        <FakeSettingsContext
          initialSettings={new Settings()
            .set(lessonProps.type, LessonType.CUSTOM)
            .set(lessonProps.customText.content, "abcdefghij")}
        >
          <FakeResultContext initialResults={faker.nextResultList(10)}>
            <PracticeScreen />
          </FakeResultContext>
        </FakeSettingsContext>
      </PageDataContext.Provider>
    </FakeIntlProvider>,
  );
  includes(
    (await r.findByTitle("Change lesson settings", { exact: false })) &&
      r.container.textContent!,
    "abcdefghij",
  );

  // The letter "a" has statistics: its details offer to remove them.
  const letterA = () => r.container.querySelector('[data-code-point="97"]')!;
  fireEvent.mouseOver(letterA());
  fireEvent.click(await r.findByText("Reset statistics"));

  // For the layout family of the lesson.
  await waitFor(() => {
    equal(recorder.requestCount, 1);
  });
  deepEqual(JSON.parse(String(recorder.request?.body)), {
    family: "qwerty",
    codePoint: 97,
  });

  // The page made the same change to its lessons as the server does to its:
  // the letter has no statistics any more, and the lesson is made again.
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
