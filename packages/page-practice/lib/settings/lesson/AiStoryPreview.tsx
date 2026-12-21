import { type AiLesson, Lesson } from "@keybr/lesson";
import { writeStory } from "@keybr/lesson-loader";
import { CurrentKeyRow, KeySetRow } from "@keybr/lesson-ui";
import { makeKeyStatsMap, useKeyResets, useResults } from "@keybr/result";
import { useSettings } from "@keybr/settings";
import {
  TextInput,
  toTextDisplaySettings,
  toTextInputSettings,
} from "@keybr/textinput";
import { StaticText } from "@keybr/textinput-ui";
import { Button, Field, FieldList, FieldSet, Icon, Para } from "@keybr/widget";
import { mdiAutoFix } from "@mdi/js";
import { type ReactNode, useEffect, useMemo, useRef, useState } from "react";
import { FormattedMessage, useIntl } from "react-intl";
import * as styles from "./LessonPreview.module.less";

type State =
  | { readonly type: "none" }
  | { readonly type: "writing" }
  | { readonly type: "error"; readonly message: string }
  | { readonly type: "story"; readonly text: string };

/** Writes a story only when asked to, to try the key and the options. */
export function AiStoryPreview({
  lesson,
}: {
  readonly lesson: AiLesson;
}): ReactNode {
  const { formatMessage } = useIntl();
  const { settings } = useSettings();
  const { results } = useResults();
  const { keyResets } = useKeyResets();
  const [state, setState] = useState<State>({ type: "none" });
  const controllerRef = useRef<AbortController | null>(null);
  useEffect(
    () => () => {
      controllerRef.current?.abort();
    },
    [],
  );
  const { lessonKeys, unlocked, needed } = useMemo(() => {
    const lessonKeys = lesson.update(
      makeKeyStatsMap(lesson.letters, lesson.filter(results), keyResets),
    );
    return { lessonKeys, ...lesson.countLetters(lessonKeys) };
  }, [lesson, results, keyResets]);

  const handleClick = () => {
    const controller = (controllerRef.current = new AbortController());
    setState({ type: "writing" });
    writeStory(
      lesson.makeRequest(lessonKeys, Lesson.rng),
      controller.signal,
    ).then(
      ({ text }) => {
        if (!controller.signal.aborted) {
          setState({ type: "story", text });
        }
      },
      (error) => {
        if (!controller.signal.aborted) {
          setState({ type: "error", message: error.message });
        }
      },
    );
  };

  return (
    <FieldSet
      legend={formatMessage({
        id: "t_Lesson_preview:",
        defaultMessage: "Lesson preview",
      })}
    >
      <div className={styles.root}>
        <KeySetRow lessonKeys={lessonKeys} />
        <CurrentKeyRow lessonKeys={lessonKeys} />
        {unlocked < needed ? (
          <Para>
            <FormattedMessage
              id="practice.aiStory.lockedLetters"
              defaultMessage="You have {unlocked} unlocked letters. A story that makes sense needs at least {needed}. Unlock more letters with the guided lessons, or allow more locked letters in the settings."
              values={{ unlocked, needed }}
            />
          </Para>
        ) : (
          <FieldList>
            <Field>
              <Button
                icon={<Icon shape={mdiAutoFix} />}
                label={formatMessage({
                  id: "t_Write_a_test_story",
                  defaultMessage: "Write a test story",
                })}
                disabled={state.type === "writing"}
                onClick={handleClick}
              />
            </Field>
            {state.type === "writing" && (
              <Field>
                <FormattedMessage
                  id="practice.aiStory.writing"
                  defaultMessage="Your story is being written…"
                />
              </Field>
            )}
          </FieldList>
        )}
        {state.type === "error" && <Para>{state.message}</Para>}
        {state.type === "story" && (
          <div className={styles.text}>
            <StaticText
              settings={toTextDisplaySettings(settings)}
              lines={
                new TextInput(
                  lesson.toLessonText(state.text, lessonKeys),
                  toTextInputSettings(settings),
                ).lines
              }
            />
          </div>
        )}
      </div>
    </FieldSet>
  );
}
