import { test } from "node:test";
import { FakeIntlProvider } from "@keybr/intl";
import { Layout, loadKeyboard } from "@keybr/keyboard";
import { AiLesson, Stories } from "@keybr/lesson";
import { LikedStories } from "@keybr/lesson-loader";
import { FakePhoneticModel } from "@keybr/phonetic-model";
import { Settings } from "@keybr/settings";
import { act, fireEvent, render } from "@testing-library/react";
import { equal, isNotNull, isNull } from "rich-assert";
import { LikedStoriesSettings } from "./LikedStoriesSettings.tsx";

test("type a liked story again, or remove it", async () => {
  const model = new FakePhoneticModel();
  const language = model.language.id;
  let removed: string | null = null;
  const liked = new LikedStories({
    list: async () => [
      { id: "1", text: "Abba. Baba.", language, time: 0 },
      { id: "2", text: "In another language.", language: "xx", time: 0 },
    ],
    add: async () => [],
    remove: async (id) => {
      removed = id;
      return [];
    },
  });
  const stories = new Stories(async () => ({ text: "Abba." }));
  const lesson = new AiLesson(
    new Settings(),
    loadKeyboard(Layout.EN_US),
    model,
    [],
    stories,
  );
  const r = render(
    <FakeIntlProvider>
      <LikedStoriesSettings lesson={lesson} liked={liked} />
    </FakeIntlProvider>,
  );
  await act(async () => {});
  isNotNull(r.queryByText("Abba. Baba.", { exact: false }));
  isNull(r.queryByText("In another language.", { exact: false }));

  await act(async () => {
    fireEvent.click(r.getByText("Type this story"));
  });
  equal(stories.getCurrent()?.text, "Abba. Baba.");
  isNotNull(r.queryByText("Your next lesson"));

  await act(async () => {
    fireEvent.click(r.getByText("Remove"));
  });
  equal(removed, "1");
  isNotNull(r.queryByText("You have not liked a story", { exact: false }));
  r.unmount();
});
