import { type AiLesson } from "@keybr/lesson";
import {
  type LikedStories,
  likedStories as defaultLikedStories,
} from "@keybr/lesson-loader";
import {
  Button,
  Description,
  Explainer,
  Field,
  FieldList,
  FieldSet,
  Icon,
  Para,
} from "@keybr/widget";
import { mdiDeleteForever, mdiHeart, mdiPlay } from "@mdi/js";
import { type ReactNode, useEffect, useSyncExternalStore } from "react";
import { FormattedMessage, useIntl } from "react-intl";
import * as styles from "./LikedStoriesSettings.module.less";

/** The liked stories of the current language, to type one of them again. */
export function LikedStoriesSettings({
  lesson,
  liked: likedStories = defaultLikedStories,
}: {
  readonly lesson: AiLesson;
  /** Replaceable in tests. */
  readonly liked?: LikedStories;
}): ReactNode {
  const { formatMessage, formatDate } = useIntl();
  const { stories } = lesson;
  const current = useSyncExternalStore(stories.subscribe, stories.getCurrent);
  const { stories: liked, error } = useSyncExternalStore(
    likedStories.subscribe,
    likedStories.getState,
  );
  useEffect(() => {
    likedStories.load();
  }, [likedStories]);
  const language = lesson.model.language.id;
  const items = (liked ?? []).filter((story) => story.language === language);
  return (
    <FieldSet
      legend={formatMessage({
        id: "t_Liked_stories",
        defaultMessage: "Liked stories",
      })}
    >
      <Explainer>
        <Description>
          <FormattedMessage
            id="settings.likedStories.description"
            defaultMessage="Like a story with the heart button next to the lesson, to type it again later. The chosen story is your next lesson, from its beginning."
          />
        </Description>
      </Explainer>
      {error != null && <Para>{error}</Para>}
      {liked != null && items.length === 0 && (
        <Para>
          <FormattedMessage
            id="settings.likedStories.none"
            defaultMessage="You have not liked a story in this language yet."
          />
        </Para>
      )}
      {items.map((story) => {
        const typing = current?.text === story.text;
        return (
          <div key={story.id} className={styles.story}>
            <Para className={styles.text}>
              <span className={styles.date}>
                <Icon shape={mdiHeart} /> {formatDate(story.time)}
              </span>{" "}
              {story.text}
            </Para>
            <FieldList>
              <Field>
                <Button
                  icon={<Icon shape={mdiPlay} />}
                  disabled={typing}
                  label={
                    typing
                      ? formatMessage({
                          id: "t_Next_lesson",
                          defaultMessage: "Your next lesson",
                        })
                      : formatMessage({
                          id: "t_Type_this_story",
                          defaultMessage: "Type this story",
                        })
                  }
                  onClick={() => {
                    stories.load({ text: story.text });
                  }}
                />
              </Field>
              <Field>
                <Button
                  icon={<Icon shape={mdiDeleteForever} />}
                  label={formatMessage({
                    id: "t_Remove",
                    defaultMessage: "Remove",
                  })}
                  onClick={() => {
                    likedStories.unlike(story.id).catch(() => {});
                  }}
                />
              </Field>
            </FieldList>
          </div>
        );
      })}
    </FieldSet>
  );
}
