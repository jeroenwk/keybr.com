import {
  type BuiltInStories,
  isUsableStory,
  type StoryRequest,
} from "@keybr/lesson";
import { Preferences, stringProp } from "@keybr/settings";
import { en } from "./stories/en.ts";
import { fr } from "./stories/fr.ts";

/** The identifiers of the stories that were shown, the last one at the end. */
export type SeenStories = {
  readonly get: () => readonly string[];
  readonly set: (ids: readonly string[]) => void;
};

const allStories: { readonly [language: string]: readonly string[] } = {
  "en": en,
  "en-GB": en,
  "fr": fr,
};

const seenProp = stringProp("prefs.practice.builtInStories", "");

/** Kept in the browser, to not begin with the same story each time. */
const seenInBrowser: SeenStories = {
  get: () =>
    Preferences.get(seenProp)
      .split(" ")
      .filter((id) => id !== ""),
  set: (ids) => {
    Preferences.set(seenProp, ids.join(" "));
  },
};

/**
 * Chooses from the stories that come with the app, which have only the given
 * letters. The ones that were not shown yet come first, then the ones that were
 * shown the longest ago. Of these, the best one to learn the focused letter.
 */
export function makeBuiltInStories(
  seen: SeenStories = seenInBrowser,
): BuiltInStories {
  return (request) => {
    const ids = seen.get();
    const [best = null] = (allStories[request.language] ?? [])
      .map((text, index) => ({
        text,
        index,
        id: `${request.language}-${index}`,
      }))
      .filter(({ text }) => isUsableStory(text, request))
      .map((item) => ({
        ...item,
        lastSeen: ids.indexOf(item.id),
        focused: countFocused(item.text, request),
      }))
      .sort(
        (a, b) =>
          a.lastSeen - b.lastSeen || b.focused - a.focused || b.index - a.index,
      );
    if (best == null) {
      return null;
    }
    seen.set([...ids.filter((id) => id !== best.id), best.id]);
    return { text: best.text };
  };
}

export const builtInStories = makeBuiltInStories();

function countFocused(text: string, { focus }: StoryRequest): number {
  return focus != null ? text.toLowerCase().split(focus).length - 1 : 0;
}
