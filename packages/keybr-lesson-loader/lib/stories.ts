import { Stories, type StoryWriter } from "@keybr/lesson";
import { expectType, request } from "@keybr/request";
import { builtInStories } from "./builtin.ts";

export const writeStory: StoryWriter = async (storyRequest, signal) => {
  const response = await request
    .use(expectType("application/json"))
    .POST("/_/ai/story")
    .signal(signal)
    .send(storyRequest);
  return await response.json();
};

/** Shared, to keep the next story when going to the settings and back. */
export const stories = new Stories(writeStory, builtInStories);
