import { test } from "node:test";
import { deepEqual, equal, isNull } from "rich-assert";
import { LikedStories, type LikedStory } from "./liked.ts";

function fakeApi() {
  let stories: LikedStory[] = [];
  let next = 1;
  let calls = 0;
  return {
    get calls() {
      return calls;
    },
    api: {
      list: async () => {
        calls++;
        return stories;
      },
      add: async (text: string, language: string) => {
        stories = [{ id: String(next++), text, language, time: 0 }, ...stories];
        return stories;
      },
      remove: async (id: string) => {
        stories = stories.filter((story) => story.id !== id);
        return stories;
      },
    },
  };
}

const tick = () => new Promise((resolve) => setTimeout(resolve, 0));

test("like and unlike stories", async () => {
  const fake = fakeApi();
  const liked = new LikedStories(fake.api);
  let events = 0;
  liked.subscribe(() => {
    events++;
  });
  isNull(liked.getState().stories);
  liked.load();
  liked.load(); // Only once.
  await tick();
  equal(fake.calls, 1);
  deepEqual(liked.getState().stories, []);

  await liked.like("Une rue.", "fr");
  equal(liked.find("Une rue.")?.id, "1");
  isNull(liked.find("Autre."));
  await liked.unlike("1");
  isNull(liked.find("Une rue."));
  equal(events, 3);
});

test("report the errors", async () => {
  const liked = new LikedStories({
    list: async () => [],
    add: async () => {
      throw new Error("Not signed in");
    },
    remove: async () => [],
  });
  await liked.like("Une rue.", "fr");
  equal(liked.getState().error, "Not signed in");
});
