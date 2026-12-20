import { lessonProps } from "@keybr/lesson";
import { useSettings } from "@keybr/settings";
import {
  CheckBox,
  Description,
  Explainer,
  Field,
  FieldList,
  FieldSet,
} from "@keybr/widget";
import { type ReactNode } from "react";
import { FormattedMessage, useIntl } from "react-intl";

export function ChronometerSettings(): ReactNode {
  const { formatMessage } = useIntl();
  const { settings, updateSettings } = useSettings();
  return (
    <FieldSet>
      <FieldList>
        <Field>
          <CheckBox
            label={formatMessage({
              id: "t_Show_chronometer",
              defaultMessage: "Show a chronometer",
            })}
            checked={settings.get(lessonProps.chronometer)}
            onChange={(value) => {
              updateSettings(settings.set(lessonProps.chronometer, value));
            }}
          />
        </Field>
      </FieldList>
      <Explainer>
        <Description>
          <FormattedMessage
            id="settings.chronometer.description"
            defaultMessage="Show the time of the current lesson. It starts when you hit the first key, and stops when you type the last letter."
          />
        </Description>
      </Explainer>
    </FieldSet>
  );
}
