import { useIntlNumbers } from "@keybr/intl";
import {
  AiEffort,
  type AiLesson,
  AiModel,
  AiServer,
  lessonProps,
  plainLetters,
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
import { AiStoryPreview } from "./AiStoryPreview.tsx";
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
        <ExtraLettersProp />
        <TextProcessing />
        {[...lesson.model.language.alphabet].some(isAccented) && (
          <PlainAccentsProp />
        )}
        <ReviewProp />
        <TargetSpeedProp />
      </FieldSet>
      <AiStoryPreview lesson={lesson} />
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
  const { size } = lessonProps.ai;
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
            step={5}
            value={settings.get(size)}
            onChange={(value) => {
              updateSettings(settings.set(size, value));
            }}
          />
        </Field>
        <Field>
          <Value value={formatNumber(settings.get(size))} />
        </Field>
      </FieldList>
    </>
  );
}

function ExtraLettersProp(): ReactNode {
  const { formatNumber } = useIntlNumbers();
  const { settings, updateSettings } = useSettings();
  const { extraLetters } = lessonProps.ai;
  return (
    <>
      <FieldList>
        <Field>
          <FormattedMessage
            id="t_Extra_letters:"
            defaultMessage="Extra letters:"
          />
        </Field>
        <Field>
          <Range
            size={16}
            min={extraLetters.min}
            max={extraLetters.max}
            step={1}
            value={settings.get(extraLetters)}
            onChange={(value) => {
              updateSettings(settings.set(extraLetters, value));
            }}
          />
        </Field>
        <Field>
          <Value value={formatNumber(settings.get(extraLetters))} />
        </Field>
      </FieldList>
      <Explainer>
        <Description>
          <FormattedMessage
            id="settings.aiExtraLetters.description"
            defaultMessage="Allow this many letters that are still locked, the next ones that you are going to unlock. They have their own color in the text. It makes the stories better when you have only a few letters."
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
