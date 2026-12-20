import { lessonProps } from "@keybr/lesson";
import { useSettings } from "@keybr/settings";
import {
  CheckBox,
  Description,
  Explainer,
  Field,
  FieldList,
} from "@keybr/widget";
import { type ReactNode } from "react";
import { FormattedMessage, useIntl } from "react-intl";

export function HighlightSentenceProp(): ReactNode {
  const { formatMessage } = useIntl();
  const { settings, updateSettings } = useSettings();
  const { highlightSentence, highlightClause } = lessonProps;
  return (
    <>
      <FieldList>
        <Field>
          <CheckBox
            checked={settings.get(highlightSentence)}
            label={formatMessage({
              id: "t_Highlight_sentence",
              defaultMessage: "Highlight the current sentence",
            })}
            onChange={(value) => {
              updateSettings(settings.set(highlightSentence, value));
            }}
          />
        </Field>
        <Field>
          <CheckBox
            checked={settings.get(highlightClause)}
            disabled={!settings.get(highlightSentence)}
            label={formatMessage({
              id: "t_Highlight_clause",
              defaultMessage: "Highlight up to the next comma",
            })}
            onChange={(value) => {
              updateSettings(settings.set(highlightClause, value));
            }}
          />
        </Field>
      </FieldList>
      <Explainer>
        <Description>
          <FormattedMessage
            id="settings.highlightSentence.description"
            defaultMessage="The sentence that you are typing is brighter than the other ones. When you type its last character, the next sentence is highlighted. Within the sentence, the part up to the next comma, semicolon or colon can be the brightest."
          />
        </Description>
      </Explainer>
    </>
  );
}
