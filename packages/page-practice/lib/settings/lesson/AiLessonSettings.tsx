import { useIntlNumbers } from "@keybr/intl";
import {
  AiEffort,
  type AiLesson,
  AiModel,
  AiServer,
  lessonProps,
  plainLetters,
  type StoryTheme,
  storyThemes,
} from "@keybr/lesson";
import { useSettings } from "@keybr/settings";
import {
  CheckBox,
  Description,
  Explainer,
  Field,
  FieldList,
  FieldSet,
  OptionList,
  Range,
  Value,
} from "@keybr/widget";
import { type ReactNode } from "react";
import { FormattedMessage, useIntl } from "react-intl";
import { AiKeyProp } from "./AiKeyProp.tsx";
import * as styles from "./AiLessonSettings.module.less";
import { AiStoryPreview } from "./AiStoryPreview.tsx";
import { HighlightSentenceProp } from "./HighlightSentenceProp.tsx";
import { LikedStoriesSettings } from "./LikedStoriesSettings.tsx";
import { TargetSpeedProp } from "./TargetSpeedProp.tsx";

export function AiLessonSettings({
  lesson,
}: {
  readonly lesson: AiLesson;
}): ReactNode {
  const { formatMessage } = useIntl();
  return (
    <>
      <Explainer>
        <Description>
          <FormattedMessage
            id="lessonType.ai.description"
            defaultMessage="Type little stories, written by an AI model with only the letters that you have unlocked in the guided lessons. You need an API key of your own."
          />
        </Description>
      </Explainer>
      <FieldSet
        legend={formatMessage({
          id: "t_AI_model",
          defaultMessage: "AI model",
        })}
      >
        <ModelProps />
        <AiKeyProp />
      </FieldSet>
      <FieldSet
        legend={formatMessage({
          id: "t_Lesson_options",
          defaultMessage: "Lesson options",
        })}
      >
        <SizeProp />
        <AgeProp />
        <ThemesProp />
        <MaxLockedProp />
        <TextProcessing />
        {[...lesson.model.language.alphabet].some(isAccented) && (
          <PlainAccentsProp />
        )}
        <HighlightSentenceProp />
        <ReviewProp />
        <TargetSpeedProp />
      </FieldSet>
      <AiStoryPreview lesson={lesson} />
      <LikedStoriesSettings lesson={lesson} />
    </>
  );
}

function ModelProps(): ReactNode {
  const { formatMessage } = useIntl();
  const { settings, updateSettings } = useSettings();
  const server = settings.get(lessonProps.ai.server);
  const effortNames = {
    low: formatMessage({ id: "t_effort_Low", defaultMessage: "Low" }),
    high: formatMessage({ id: "t_effort_High", defaultMessage: "High" }),
    max: formatMessage({ id: "t_effort_Maximum", defaultMessage: "Maximum" }),
  } as { readonly [id: string]: string };
  return (
    <>
      <FieldList>
        <Field>
          <FormattedMessage id="t_AI_server:" defaultMessage="Server:" />
        </Field>
        <Field>
          <OptionList
            size={16}
            options={[...AiServer.ALL].map(({ id, name }) => ({
              value: id,
              name,
            }))}
            value={server.id}
            onSelect={(id) => {
              updateSettings(
                settings.set(lessonProps.ai.server, AiServer.ALL.get(id)),
              );
            }}
          />
        </Field>
        <Field>
          <FormattedMessage id="t_AI_model:" defaultMessage="Model:" />
        </Field>
        <Field>
          <OptionList
            size={16}
            options={[...AiModel.ALL].map(({ id, name }) => ({
              value: id,
              name,
            }))}
            value={settings.get(lessonProps.ai.model).id}
            onSelect={(id) => {
              updateSettings(
                settings.set(lessonProps.ai.model, AiModel.ALL.get(id)),
              );
            }}
          />
        </Field>
        <Field>
          <FormattedMessage id="t_AI_effort:" defaultMessage="Effort:" />
        </Field>
        <Field>
          <OptionList
            size={16}
            options={[...AiEffort.ALL].map(({ id }) => ({
              value: id,
              name: effortNames[id],
            }))}
            value={settings.get(lessonProps.ai.effort).id}
            onSelect={(id) => {
              updateSettings(
                settings.set(lessonProps.ai.effort, AiEffort.ALL.get(id)),
              );
            }}
          />
        </Field>
      </FieldList>
      {server === AiServer.ZAI_CODING && (
        <Description>
          <FormattedMessage
            id="settings.aiCodingPlan.description"
            defaultMessage="Note: Z.AI allows the Coding Plan only in the tools that it supports, and keybr is not one of them. Z.AI can limit or block your account for this. The pay per use API does not have this restriction, but needs its own key."
          />
        </Description>
      )}
      <Explainer>
        <Description>
          <FormattedMessage
            id="settings.aiEffort.description"
            defaultMessage="With more effort the model makes fewer mistakes with the letters, but it takes longer and uses more of your quota. The next story is written while you type the current one."
          />
        </Description>
      </Explainer>
    </>
  );
}

function SizeProp(): ReactNode {
  const { formatNumber } = useIntlNumbers();
  const { settings, updateSettings } = useSettings();
  const { size, lessonSize } = lessonProps.ai;
  const storyWords = settings.get(size);
  const lessonWords = Math.min(settings.get(lessonSize), storyWords);
  return (
    <>
      <FieldList>
        <Field>
          <FormattedMessage
            id="t_Story_length_in_words:"
            defaultMessage="Story length in words:"
          />
        </Field>
        <Field>
          <Range
            size={16}
            min={size.min}
            max={size.max}
            step={10}
            value={storyWords}
            onChange={(value) => {
              updateSettings(settings.set(size, value));
            }}
          />
        </Field>
        <Field>
          <Value value={formatNumber(storyWords)} />
        </Field>
      </FieldList>
      <FieldList>
        <Field>
          <FormattedMessage
            id="t_Lesson_length_in_words:"
            defaultMessage="Lesson length in words:"
          />
        </Field>
        <Field>
          <Range
            size={16}
            min={lessonSize.min}
            max={storyWords}
            step={5}
            value={lessonWords}
            onChange={(value) => {
              updateSettings(
                settings.set(
                  lessonSize,
                  // The whole story, also when it gets longer.
                  value >= storyWords ? lessonSize.max : value,
                ),
              );
            }}
          />
        </Field>
        <Field>
          <Value value={formatNumber(lessonWords)} />
        </Field>
      </FieldList>
      <Explainer>
        <Description>
          <FormattedMessage
            id="settings.aiLessonSize.description"
            defaultMessage="A story that is longer than a lesson continues in the next lessons. A lesson ends with a sentence, so its length can differ a little."
          />
        </Description>
      </Explainer>
    </>
  );
}

function TextProcessing(): ReactNode {
  const { formatMessage } = useIntl();
  const { settings, updateSettings } = useSettings();
  return (
    <FieldList>
      <Field>
        <CheckBox
          checked={settings.get(lessonProps.ai.lettersOnly)}
          label={formatMessage({
            id: "t_Remove_punctuation_characters",
            defaultMessage: "Remove punctuation characters",
          })}
          title={formatMessage({
            id: "settings.customTextLettersOnly.description",
            defaultMessage:
              "Remove punctuation from the text to make it simpler to type.",
          })}
          onChange={(value) => {
            updateSettings(settings.set(lessonProps.ai.lettersOnly, value));
          }}
        />
      </Field>
      <Field>
        <CheckBox
          checked={settings.get(lessonProps.ai.lowercase)}
          label={formatMessage({
            id: "t_Transform_to_lowercase",
            defaultMessage: "Transform to lowercase",
          })}
          title={formatMessage({
            id: "settings.customTextLowercase.description",
            defaultMessage:
              "Transform all text to lower case to make it simpler to type.",
          })}
          onChange={(value) => {
            updateSettings(settings.set(lessonProps.ai.lowercase, value));
          }}
        />
      </Field>
    </FieldList>
  );
}

function MaxLockedProp(): ReactNode {
  const { formatPercents } = useIntlNumbers();
  const { settings, updateSettings } = useSettings();
  const { maxLocked } = lessonProps.ai;
  return (
    <>
      <FieldList>
        <Field>
          <FormattedMessage
            id="t_Maximum_locked_letters:"
            defaultMessage="Maximum locked letters:"
          />
        </Field>
        <Field>
          <Range
            size={16}
            min={maxLocked.min * 100}
            max={maxLocked.max * 100}
            step={1}
            value={Math.round(settings.get(maxLocked) * 100)}
            onChange={(value) => {
              updateSettings(settings.set(maxLocked, value / 100));
            }}
          />
        </Field>
        <Field>
          <Value value={formatPercents(settings.get(maxLocked))} />
        </Field>
      </FieldList>
      <Explainer>
        <Description>
          <FormattedMessage
            id="settings.aiMaxLocked.description"
            defaultMessage="How many of all the letters in a story can be letters that you have not unlocked yet. They have their own color in the text, and they have to be typed correctly, but they are not measured. A few percent already makes the stories much better when you have only a few letters."
          />
        </Description>
      </Explainer>
    </>
  );
}

function AgeProp(): ReactNode {
  const { formatNumber } = useIntlNumbers();
  const { settings, updateSettings } = useSettings();
  const { age } = lessonProps.ai;
  return (
    <FieldList>
      <Field>
        <FormattedMessage
          id="t_Age_of_the_reader:"
          defaultMessage="Age of the reader:"
        />
      </Field>
      <Field>
        <Range
          size={16}
          min={age.min}
          max={age.max}
          step={1}
          value={settings.get(age)}
          onChange={(value) => {
            updateSettings(settings.set(age, value));
          }}
        />
      </Field>
      <Field>
        <Value value={formatNumber(settings.get(age))} />
      </Field>
    </FieldList>
  );
}

function ThemesProp(): ReactNode {
  const { formatMessage } = useIntl();
  const { settings, updateSettings } = useSettings();
  const themes = settings.get(lessonProps.ai.themes);
  const names: { readonly [theme in StoryTheme]: string } = {
    "science": formatMessage({
      id: "t_theme_Science",
      defaultMessage: "Science",
    }),
    "biology": formatMessage({
      id: "t_theme_Biology",
      defaultMessage: "Biology",
    }),
    "nature": formatMessage({ id: "t_theme_Nature", defaultMessage: "Nature" }),
    "history": formatMessage({
      id: "t_theme_History",
      defaultMessage: "History",
    }),
    "travel": formatMessage({ id: "t_theme_Travel", defaultMessage: "Travel" }),
    "sports": formatMessage({ id: "t_theme_Sports", defaultMessage: "Sports" }),
    "daily-life": formatMessage({
      id: "t_theme_Daily_life",
      defaultMessage: "Daily life",
    }),
    "adventure": formatMessage({
      id: "t_theme_Adventure",
      defaultMessage: "Adventure",
    }),
    "fable": formatMessage({ id: "t_theme_Fable", defaultMessage: "Fable" }),
    "fairy-tale": formatMessage({
      id: "t_theme_Fairy_tale",
      defaultMessage: "Fairy tale",
    }),
    "fantasy": formatMessage({
      id: "t_theme_Fantasy",
      defaultMessage: "Fantasy",
    }),
    "science-fiction": formatMessage({
      id: "t_theme_Science_fiction",
      defaultMessage: "Science fiction",
    }),
    "mystery": formatMessage({
      id: "t_theme_Mystery",
      defaultMessage: "Mystery",
    }),
    "thriller": formatMessage({
      id: "t_theme_Thriller",
      defaultMessage: "Thriller",
    }),
    "romance": formatMessage({
      id: "t_theme_Romance",
      defaultMessage: "Romance",
    }),
    "humor": formatMessage({ id: "t_theme_Humor", defaultMessage: "Humor" }),
  };
  return (
    <>
      <FieldList>
        <Field>
          <FormattedMessage id="t_Themes:" defaultMessage="Themes:" />
        </Field>
      </FieldList>
      <div className={styles.themes}>
        {storyThemes.map((theme) => (
          <CheckBox
            key={theme}
            label={names[theme]}
            checked={themes.includes(theme)}
            onChange={(checked) => {
              updateSettings(
                settings.set(
                  lessonProps.ai.themes,
                  storyThemes.filter((item) =>
                    item === theme ? checked : themes.includes(item),
                  ),
                ),
              );
            }}
          />
        ))}
      </div>
      <Explainer>
        <Description>
          <FormattedMessage
            id="settings.aiThemes.description"
            defaultMessage="Each story has one of the selected themes. If you select nothing, then a story can be about anything."
          />
        </Description>
      </Explainer>
    </>
  );
}

function ReviewProp(): ReactNode {
  const { formatMessage } = useIntl();
  const { settings, updateSettings } = useSettings();
  const { review } = lessonProps.ai;
  return (
    <>
      <FieldList>
        <Field>
          <CheckBox
            checked={settings.get(review)}
            label={formatMessage({
              id: "t_Review_stories",
              defaultMessage: "Check that the story makes sense",
            })}
            onChange={(value) => {
              updateSettings(settings.set(review, value));
            }}
          />
        </Field>
      </FieldList>
      <Explainer>
        <Description>
          <FormattedMessage
            id="settings.aiReview.description"
            defaultMessage="The model reads each story again as an editor, and rewrites it if there are mistakes or sentences without meaning. This takes longer and uses more of your quota."
          />
        </Description>
      </Explainer>
    </>
  );
}

function PlainAccentsProp(): ReactNode {
  const { formatMessage } = useIntl();
  const { settings, updateSettings } = useSettings();
  const { plainAccents } = lessonProps.ai;
  return (
    <>
      <FieldList>
        <Field>
          <CheckBox
            checked={settings.get(plainAccents)}
            label={formatMessage({
              id: "t_Letters_without_accents",
              defaultMessage: "Replace accented letters with plain letters",
            })}
            onChange={(value) => {
              updateSettings(settings.set(plainAccents, value));
            }}
          />
        </Field>
      </FieldList>
      <Explainer>
        <Description>
          <FormattedMessage
            id="settings.aiPlainAccents.description"
            defaultMessage="Stories can have words with accented letters that you have not unlocked, and you type them without the accent: “e” instead of “é”, “a” instead of “à”. An accented letter that you have unlocked keeps its accent."
          />
        </Description>
      </Explainer>
    </>
  );
}

function isAccented(codePoint: number): boolean {
  const char = String.fromCodePoint(codePoint);
  return plainLetters(char) !== char;
}
