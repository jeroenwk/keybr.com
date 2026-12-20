import { lessonProps } from "@keybr/lesson";
import { expectType, request } from "@keybr/request";
import { useSettings } from "@keybr/settings";
import {
  Button,
  Description,
  Explainer,
  Field,
  FieldList,
  Icon,
  Para,
  TextField,
} from "@keybr/widget";
import { mdiContentSave, mdiDeleteForever } from "@mdi/js";
import { type ReactNode, useEffect, useState } from "react";
import { FormattedMessage, useIntl } from "react-intl";

type Keys = { readonly servers: readonly string[] };

const json = request.use(expectType("application/json"));

/** The key is saved immediately, and it is never sent back by the server. */
export function AiKeyProp(): ReactNode {
  const { formatMessage } = useIntl();
  const { settings } = useSettings();
  const server = settings.get(lessonProps.ai.server).id;
  const [keys, setKeys] = useState<Keys | null>(null);
  const [value, setValue] = useState("");
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    let didCancel = false;
    json
      .GET("/_/ai/keys")
      .send()
      .then((response) => response.json<Keys>())
      .then(
        (keys) => {
          if (!didCancel) {
            setKeys(keys);
          }
        },
        (error) => {
          if (!didCancel) {
            setError(error.message);
          }
        },
      );
    return () => {
      didCancel = true;
    };
  }, []);

  const save = (key: string | null) => {
    setError(null);
    json
      .PUT("/_/ai/keys")
      .send({ server, key })
      .then((response) => response.json<Keys>())
      .then(
        (keys) => {
          setKeys(keys);
          setValue("");
        },
        (error) => {
          setError(error.message);
        },
      );
  };

  return (
    <>
      <FieldList>
        <Field>
          <FormattedMessage id="t_API_key:" defaultMessage="API key:" />
        </Field>
        {keys?.servers.includes(server) ? (
          <>
            <Field>
              <FormattedMessage
                id="settings.aiKey.saved"
                defaultMessage="Saved on the server"
              />
            </Field>
            <Field>
              <Button
                size={16}
                icon={<Icon shape={mdiDeleteForever} />}
                label={formatMessage({
                  id: "t_Remove_key",
                  defaultMessage: "Remove",
                })}
                onClick={() => {
                  save(null);
                }}
              />
            </Field>
          </>
        ) : (
          <>
            <Field>
              <TextField
                size={24}
                type="password"
                name="ai-api-key"
                value={value}
                onChange={setValue}
              />
            </Field>
            <Field>
              <Button
                size={16}
                icon={<Icon shape={mdiContentSave} />}
                label={formatMessage({
                  id: "t_Save_key",
                  defaultMessage: "Save",
                })}
                disabled={value.trim() === ""}
                onClick={() => {
                  save(value.trim());
                }}
              />
            </Field>
          </>
        )}
      </FieldList>
      {error != null && <Para>{error}</Para>}
      <Explainer>
        <Description>
          <FormattedMessage
            id="settings.aiKey.description"
            defaultMessage="Create a key on the Z.AI website. It is stored on this keybr server, only for your account, and it is used only to ask Z.AI for stories."
          />
        </Description>
      </Explainer>
    </>
  );
}
