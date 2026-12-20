import { type AiLesson } from "@keybr/lesson";
import {
  type LikedStories,
  likedStories as defaultLikedStories,
} from "@keybr/lesson-loader";
import { Icon, IconButton } from "@keybr/widget";
import { mdiHeart, mdiHeartOutline } from "@mdi/js";
import { type ReactNode, useEffect, useSyncExternalStore } from "react";
import { useIntl } from "react-intl";

/** Likes the story which is being typed, to type it again later. */
export function LikeStoryButton({
  lesson,
  liked: likedStories = defaultLikedStories,
}: {
  readonly lesson: AiLesson;
  /** Replaceable in tests. */
  readonly liked?: LikedStories;
}): ReactNode {
  const { formatMessage } = useIntl();
  const { stories } = lesson;
  const story = useSyncExternalStore(stories.subscribe, stories.getCurrent);
  const { error } = useSyncExternalStore(
    likedStories.subscribe,
    likedStories.getState,
  );
  useEffect(() => {
    likedStories.load();
  }, [likedStories]);
  if (story == null) {
    return null;
  }
  const liked = likedStories.find(story.text);
  const title =
    liked != null
      ? formatMessage({
          id: "practice.widget.unlikeStory.description",
          defaultMessage:
            "You like this story. Click to remove it from your liked stories.",
        })
      : formatMessage({
          id: "practice.widget.likeStory.description",
          defaultMessage:
            "Like this story, to type it again later. Your liked stories are in the settings.",
        });
  return (
    <IconButton
      icon={<Icon shape={liked != null ? mdiHeart : mdiHeartOutline} />}
      title={error != null ? `${title}\n${error}` : title}
      onClick={() => {
        if (liked != null) {
          likedStories.unlike(liked.id).catch(() => {});
        } else {
          likedStories
            .like(story.text, lesson.model.language.id)
            .catch(() => {});
        }
      }}
    />
  );
}
