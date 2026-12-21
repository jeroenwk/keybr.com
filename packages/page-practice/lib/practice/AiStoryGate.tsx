import { type AiLesson, lessonProps, LessonType } from "@keybr/lesson";
import { type KeyStatsMap } from "@keybr/result";
import { useSettings } from "@keybr/settings";
import { Button, Field, FieldList, Icon, Para, useView } from "@keybr/widget";
import { mdiCog, mdiSchool } from "@mdi/js";
import { type ReactNode, useEffect } from "react";
import { FormattedMessage, useIntl } from "react-intl";
import { views } from "../views.tsx";
import * as styles from "./AiStoryGate.module.less";

/** Shows the children if there are enough letters for a story, or tells why not. */
export function AiStoryGate({
  lesson,
  keyStatsMap,
  children,
}: {
  readonly lesson: AiLesson;
  readonly keyStatsMap: KeyStatsMap;
  readonly children: ReactNode;
}): ReactNode {
  const { stories } = lesson;
  const { formatMessage } = useIntl();
  const { settings, updateSettings } = useSettings();
  const { setView } = useView(views);
  useEffect(() => {
    // Back from the settings, where the API key may have been added: try
    // again instead of keeping the error of the last attempt.
    if (stories.getState().type === "error") {
      stories.retry();
    }
  }, [stories]);
  const { unlocked, needed } = lesson.countLetters(lesson.update(keyStatsMap));

  const settingsButton = (
    <Field>
      <Button
        icon={<Icon shape={mdiCog} />}
        label={formatMessage({
          id: "t_Change_settings",
          defaultMessage: "Change settings",
        })}
        onClick={() => {
          setView("settings");
        }}
      />
    </Field>
  );

  if (unlocked < needed) {
    return (
      <div className={styles.root}>
        <Para>
          <FormattedMessage
            id="practice.aiStory.lockedLetters"
            defaultMessage="You have {unlocked} unlocked letters. A story that makes sense needs at least {needed}. Unlock more letters with the guided lessons, or allow more locked letters in the settings."
            values={{ unlocked, needed }}
          />
        </Para>
        <FieldList>
          <Field.Filler />
          <Field>
            <Button
              icon={<Icon shape={mdiSchool} />}
              label={formatMessage({
                id: "t_Guided_lessons",
                defaultMessage: "Guided lessons",
              })}
              onClick={() => {
                updateSettings(
                  settings.set(lessonProps.type, LessonType.GUIDED),
                );
              }}
            />
          </Field>
          {settingsButton}
          <Field.Filler />
        </FieldList>
      </div>
    );
  }

  return children;
}
