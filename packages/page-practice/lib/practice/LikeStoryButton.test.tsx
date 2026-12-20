import { test } from "node:test";
import { FakeIntlProvider } from "@keybr/intl";
import { Layout, loadKeyboard } from "@keybr/keyboard";
import { AiLesson, Stories } from "@keybr/lesson";
import { LikedStories, type LikedStory } from "@keybr/lesson-loader";
import { FakePhoneticModel } from "@keybr/phonetic-model";
import { Settings } from "@keybr/settings";
import { act, fireEvent, render } from "@testing-library/react";
import { deepEqual, equal, isNotNull, isNull } from "rich-assert";
import { LikeStoryButton } from "./LikeStoryButton.tsx";

function fakeLikedStories() {
  let stories: LikedStory[] = [];
  return new LikedStories({
    list: async () => stories,
    add: async (text, language) => {
      stories = [{ id: `id${stories.length}`, text, language, time: 0 }];
      return stories;
    },
    remove: async (id) => {
      stories = stories.filter((story) => story.id !== id);
      return stories;
    },
  });
}

test("like the story which is being typed", async () => {
  const stories = new Stories(async () => ({ text: "Abba." }));
  const lesson = new AiLesson(
    new Settings(),
    loadKeyboard(Layout.EN_US),
    new FakePhoneticModel(),
    [],
    stories,
  );
  const liked = fakeLikedStories();
  const r = render(
    <FakeIntlProvider>
      <LikeStoryButton lesson={lesson} liked={liked} />
    </FakeIntlProvider>,
  );
  await act(async () => {});
  // No story yet.
  isNull(r.container.querySelector("button"));

  await act(async () => {
    stories.load({ text: "Abba. Baba." });
  });
  const button = r.container.querySelector("button")!;
  isNotNull(button);
  equal(button.title.startsWith("Like this story"), true);

  await act(async () => {
    fireEvent.click(button);
  });
  deepEqual(
    liked.getState().stories?.map(({ text, language }) => ({ text, language })),
    [{ text: "Abba. Baba.", language: lesson.model.language.id }],
  );
  equal(
    r.container.querySelector("button")!.title.startsWith("You like"),
    true,
  );

  await act(async () => {
    fireEvent.click(r.container.querySelector("button")!);
  });
  deepEqual(liked.getState().stories, []);
  r.unmount();
});
