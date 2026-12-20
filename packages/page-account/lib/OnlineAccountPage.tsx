import { type UserDetails } from "@keybr/pages-shared";
import { expectType, request } from "@keybr/request";
import {
  Article,
  Button,
  Field,
  FieldList,
  FieldSet,
  Icon,
  Para,
  TextField,
} from "@keybr/widget";
import { mdiCloudSync, mdiExitToApp, mdiLinkVariant } from "@mdi/js";
import { type ReactNode, useState } from "react";
import { useSignInActions } from "./actions.ts";
import { EmailLoginForm } from "./EmailLoginForm.tsx";

export type OnlineActions = {
  readonly signIn: (link: string) => Promise<void>;
  readonly signOut: () => Promise<void>;
  readonly sync: () => Promise<{
    readonly downloaded: number;
    readonly uploaded: number;
  }>;
};

const defaultActions: OnlineActions = {
  signIn: async (link) => {
    const response = await request
      .use(expectType("application/json"))
      .POST("/_/online/sign-in")
      .send({ link });
    await response.json();
    window.location.assign("/"); // Full reload, as the new user.
  },
  signOut: async () => {
    const response = await request.POST("/_/online/sign-out").send();
    await response.blob(); // Ignore.
    window.location.assign("/account");
  },
  sync: async () => {
    const response = await request
      .use(expectType("application/json"))
      .POST("/_/online/sync")
      .send();
    return await response.json();
  },
};

/** The account page in server mode. */
export function OnlineAccountPage({
  user,
  actions = defaultActions,
}: {
  readonly user: UserDetails | null;
  readonly actions?: OnlineActions;
}): ReactNode {
  return (
    <Article>
      <h1>Account</h1>
      {user != null ? (
        <SignedIn user={user} actions={actions} />
      ) : (
        <SignedOut actions={actions} />
      )}
    </Article>
  );
}

function useTask() {
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState<string | null>(null);
  const run = (task: () => Promise<string | void>) => {
    setBusy(true);
    setMessage(null);
    task()
      .then(
        (value) => setMessage(value ?? null),
        (err) => setMessage(String(err?.message ?? err)),
      )
      .finally(() => setBusy(false));
  };
  return { busy, message, run };
}

function SignedOut({ actions }: { readonly actions: OnlineActions }) {
  const { actions: signInActions } = useSignInActions();
  const { busy, message, run } = useTask();
  const [link, setLink] = useState("");
  return (
    <>
      <FieldSet legend="1. Get a login link">
        <Para>
          Sign in with your keybr.com account. Enter its e-mail address, and
          keybr.com sends you a login link. Do you use Google to sign in to
          keybr.com? Then enter your Google e-mail address.
        </Para>
        <EmailLoginForm actions={signInActions} description={false} />
      </FieldSet>
      <FieldSet legend="2. Paste the login link">
        <Para>
          Do not click the link in the e-mail, because it opens keybr.com. Copy
          it (right-click, then “Copy link”) and paste it here.
        </Para>
        <FieldList>
          <Field>
            <TextField
              size={32}
              placeholder="https://www.keybr.com/login/…"
              value={link}
              onChange={setLink}
            />
          </Field>
          <Field>
            <Button
              disabled={busy || !link.trim()}
              icon={<Icon shape={mdiLinkVariant} />}
              label="Sign in"
              onClick={() => run(() => actions.signIn(link.trim()))}
            />
          </Field>
        </FieldList>
        {busy && <Para>Signing in and getting your lessons…</Para>}
        {message != null && <Para>{message}</Para>}
      </FieldSet>
    </>
  );
}

function SignedIn({
  user,
  actions,
}: {
  readonly user: UserDetails;
  readonly actions: OnlineActions;
}) {
  const { busy, message, run } = useTask();
  return (
    <FieldSet legend="keybr.com account">
      <Para>
        Signed in as <strong>{user.email}</strong>. Your lessons are synced with
        keybr.com automatically.
      </Para>
      <FieldList>
        <Field>
          <Button
            disabled={busy}
            icon={<Icon shape={mdiCloudSync} />}
            label="Sync now"
            onClick={() =>
              run(async () => {
                const { downloaded, uploaded } = await actions.sync();
                return (
                  `Lessons received from keybr.com: ${downloaded}. ` +
                  `Lessons sent to keybr.com: ${uploaded}.`
                );
              })
            }
          />
        </Field>
        <Field>
          <Button
            disabled={busy}
            icon={<Icon shape={mdiExitToApp} />}
            label="Sign out"
            onClick={() => run(() => actions.signOut())}
          />
        </Field>
      </FieldList>
      {busy && <Para>Working…</Para>}
      {message != null && <Para>{message}</Para>}
    </FieldSet>
  );
}
