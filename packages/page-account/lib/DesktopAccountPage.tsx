import {
  Article,
  Button,
  FieldSet,
  Icon,
  Para,
  TextField,
} from "@keybr/widget";
import {
  mdiAccountCircle,
  mdiCloudDownload,
  mdiExitToApp,
  mdiLinkVariant,
} from "@mdi/js";
import { type ReactNode, useCallback, useEffect, useState } from "react";

/**
 * The API that the desktop app (Electron) exposes to the page.
 * See `desktop/preload.cjs`.
 */
export type DesktopBridge = {
  readonly onlineStatus: () => Promise<OnlineStatus>;
  readonly signIn: (url?: string) => Promise<OnlineStatus>;
  readonly signOut: () => Promise<OnlineStatus>;
  readonly importFromOnline: () => Promise<ImportReport>;
};

export type OnlineStatus =
  | { readonly state: "signed-in"; readonly name: string | null }
  | { readonly state: "signed-out" }
  | { readonly state: "offline"; readonly message: string };

export type ImportReport = {
  readonly received: number;
  readonly imported: number;
  readonly skipped: number;
  readonly settings: boolean;
};

export function getDesktopBridge(): DesktopBridge | null {
  return (globalThis as any).keybrDesktop ?? null;
}

export function DesktopAccountPage({
  bridge,
}: {
  readonly bridge: DesktopBridge | null;
}): ReactNode {
  return (
    <Article>
      <h1>Account</h1>
      <FieldSet legend="This computer">
        <Para>
          Your typing data and settings are stored on this computer, in the
          keybr app. Everything works without an internet connection.
        </Para>
      </FieldSet>
      {bridge != null ? (
        <OnlineAccount bridge={bridge} />
      ) : (
        <FieldSet legend="keybr.com online account">
          <Para>Open this page in the keybr desktop app to connect it.</Para>
        </FieldSet>
      )}
    </Article>
  );
}

function OnlineAccount({ bridge }: { readonly bridge: DesktopBridge }) {
  const [status, setStatus] = useState<OnlineStatus | null>(null);
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState<string | null>(null);
  const [link, setLink] = useState("");

  const run = useCallback(async (task: () => Promise<void>) => {
    setBusy(true);
    setMessage(null);
    try {
      await task();
    } catch (err: any) {
      setMessage(`Something went wrong: ${err?.message ?? err}`);
    } finally {
      setBusy(false);
    }
  }, []);

  useEffect(() => {
    let cancelled = false;
    bridge.onlineStatus().then(
      (value) => {
        if (!cancelled) setStatus(value);
      },
      (err: any) => {
        if (!cancelled) {
          setStatus({ state: "offline", message: String(err?.message ?? err) });
        }
      },
    );
    return () => {
      cancelled = true;
    };
  }, [bridge]);

  return (
    <FieldSet legend="keybr.com online account">
      <Para>
        Sign in with the account you use on keybr.com to load your online typing
        history and settings into this app. This needs an internet connection.
        Uploading results from this app back to keybr.com is not available yet.
      </Para>
      {status == null && <Para>Checking…</Para>}
      {status?.state === "offline" && (
        <Para>
          keybr.com cannot be reached right now ({status.message}). Check your
          internet connection and try again.
        </Para>
      )}
      {status?.state === "signed-in" && (
        <>
          <Para>
            Signed in to keybr.com
            {status.name != null ? (
              <>
                {" "}
                as <strong>{status.name}</strong>
              </>
            ) : null}
            .
          </Para>
          <Para>
            <Button
              disabled={busy}
              icon={<Icon shape={mdiCloudDownload} />}
              label="Import from keybr.com"
              onClick={() => {
                run(async () => {
                  const report = await bridge.importFromOnline();
                  setMessage(
                    `Imported ${report.imported} lessons ` +
                      `(${report.skipped} were already here)` +
                      (report.settings ? " and your settings." : "."),
                  );
                }).catch(() => {});
              }}
            />{" "}
            <Button
              disabled={busy}
              icon={<Icon shape={mdiExitToApp} />}
              label="Sign out of keybr.com"
              onClick={() => {
                run(async () => {
                  setStatus(await bridge.signOut());
                }).catch(() => {});
              }}
            />
          </Para>
        </>
      )}
      {(status?.state === "signed-out" || status?.state === "offline") && (
        <>
          <Para>
            <Button
              disabled={busy}
              icon={<Icon shape={mdiAccountCircle} />}
              label="Sign in to keybr.com"
              onClick={() => {
                run(async () => {
                  setStatus(await bridge.signIn());
                }).catch(() => {});
              }}
            />
          </Para>
          <Para>
            <strong>Use your Google account?</strong> Google does not allow
            signing in from inside apps. Instead, choose “Sign in with e-mail”
            in the sign-in window and enter the e-mail address of your Google
            account: keybr.com recognizes accounts by e-mail address, so you get
            the same account and data. Then copy the login link from the e-mail
            that keybr.com sends you, and paste it here:
          </Para>
          <Para>
            <TextField
              placeholder="https://www.keybr.com/login/…"
              value={link}
              onChange={setLink}
            />{" "}
            <Button
              disabled={busy || !link.trim()}
              icon={<Icon shape={mdiLinkVariant} />}
              label="Use login link"
              onClick={() => {
                run(async () => {
                  setStatus(await bridge.signIn(link.trim()));
                  setLink("");
                }).catch(() => {});
              }}
            />
          </Para>
        </>
      )}
      {busy && <Para>Working…</Para>}
      {message != null && (
        <>
          <Para>{message}</Para>
          {message.startsWith("Imported") && (
            <Para>
              <Button
                label="Show my profile"
                onClick={() => {
                  // Full reload, so that the imported data and settings are used.
                  window.location.assign("/profile");
                }}
              />
            </Para>
          )}
        </>
      )}
    </FieldSet>
  );
}
