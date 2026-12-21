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
  mdiCloudSync,
  mdiCogSync,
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
  readonly syncLessons: () => Promise<SyncReport>;
  readonly copySettings: () => Promise<{ readonly copied: boolean }>;
  /** Says that the page saved the settings; the app syncs them with keybr.com. */
  readonly settingsChanged: () => void;
};

export type OnlineStatus =
  | { readonly state: "signed-in"; readonly name: string | null }
  | { readonly state: "signed-out" }
  | { readonly state: "offline"; readonly message: string };

export type SyncReport = {
  /** Lessons added to the app from keybr.com. */
  readonly downloaded: number;
  /** Lessons in the app that were missing on keybr.com. */
  readonly toUpload: number;
  /** Lessons uploaded to keybr.com. */
  readonly uploaded: number;
  /** The user chose not to upload this time. */
  readonly uploadCancelled: boolean;
  /** Settings taken into the app from keybr.com; the page reloads to use them. */
  readonly settingsPulled: number;
  /** Settings sent to keybr.com. */
  readonly settingsPushed: number;
  /**
   * The app shows another profile than before, or the name or the picture of
   * the profile changed; the page reloads to show it.
   */
  readonly profileChanged: boolean;
};

export function describeSync(report: SyncReport): string {
  const lessons = (n: number) => `${n} lesson${n === 1 ? "" : "s"}`;
  const settings = (n: number) => `${n} setting${n === 1 ? "" : "s"}`;
  const parts: string[] = [];
  parts.push(
    report.downloaded > 0
      ? `Added ${lessons(report.downloaded)} from keybr.com to the app.`
      : "No new lessons on keybr.com.",
  );
  if (report.toUpload === 0) {
    parts.push("keybr.com already has all lessons from the app.");
  } else if (report.uploadCancelled) {
    parts.push(
      `${lessons(report.toUpload)} from the app were not uploaded; ` +
        "sync again to upload them.",
    );
  } else {
    parts.push(`Uploaded ${lessons(report.uploaded)} to keybr.com.`);
  }
  if (report.settingsPulled > 0) {
    parts.push(`Took ${settings(report.settingsPulled)} from keybr.com.`);
  }
  if (report.settingsPushed > 0) {
    parts.push(`Sent ${settings(report.settingsPushed)} to keybr.com.`);
  }
  return parts.join(" ");
}

export function getDesktopBridge(): DesktopBridge | null {
  return (globalThis as any).keybrDesktop ?? null;
}

export function DesktopAccountPage({
  bridge,
  shared = false,
  profileName = null,
  reload = () => window.location.reload(),
}: {
  readonly bridge: DesktopBridge | null;
  /** Opened from another computer on the local network. */
  readonly shared?: boolean;
  /** The name of the profile which the app shows; null if it has none. */
  readonly profileName?: string | null;
  /** Reloads the page; replaceable in tests. */
  readonly reload?: () => void;
}): ReactNode {
  return (
    <Article>
      <h1>Account</h1>
      {shared ? (
        <FieldSet legend="Shared keybr">
          <Para>
            This keybr is shared from another computer on your network, and you
            are using its account. Your typing data and settings are stored on
            that computer, in the keybr app.
          </Para>
        </FieldSet>
      ) : (
        <FieldSet legend="This computer">
          <Para>
            Your typing data and settings are stored on this computer, in the
            keybr app. Everything works without an internet connection.
          </Para>
        </FieldSet>
      )}{" "}
      {bridge != null ? (
        <OnlineAccount
          bridge={bridge}
          profileName={profileName}
          reload={reload}
        />
      ) : shared ? (
        <FieldSet legend="keybr.com online account">
          <Para>
            The link with keybr.com is managed in the keybr app on the computer
            that shares it. Your lessons are synced from there.
          </Para>
        </FieldSet>
      ) : (
        <FieldSet legend="keybr.com online account">
          <Para>Open this page in the keybr desktop app to connect it.</Para>
        </FieldSet>
      )}
    </Article>
  );
}

function OnlineAccount({
  bridge,
  profileName,
  reload,
}: {
  readonly bridge: DesktopBridge;
  readonly profileName: string | null;
  readonly reload: () => void;
}) {
  const [status, setStatus] = useState<OnlineStatus | null>(null);
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState<string | null>(null);
  const [link, setLink] = useState("");
  const [changed, setChanged] = useState(false);

  const run = useCallback(async (task: () => Promise<void>) => {
    setBusy(true);
    setMessage(null);
    setChanged(false);
    try {
      await task();
    } catch (err: any) {
      setMessage(`Something went wrong: ${err?.message ?? err}`);
    } finally {
      setBusy(false);
    }
  }, []);

  // Once signed in, the page reloads: it shows the profile of the account,
  // which may be another one than the page has (each account has its own).
  const signIn = async (url?: string): Promise<void> => {
    const status = await bridge.signIn(url);
    if (status.state === "signed-in") {
      reload();
    } else {
      setStatus(status);
    }
  };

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
        Each keybr.com account has its own profile in this app, with its lessons
        and its settings, and the app shows the name and the picture of the
        account. Sign in with the account you use on keybr.com to sync your
        lessons and settings between this app and your online profile, in both
        directions. This needs an internet connection; the app itself works
        offline. The app syncs automatically when it starts and before it
        closes. Settings you change in the app are sent to keybr.com right away;
        settings changed on keybr.com are taken into the app when it starts, or
        when you sync.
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
              icon={<Icon shape={mdiCloudSync} />}
              label="Sync with keybr.com"
              title="Adds new keybr.com lessons to the app, uploads the app's new lessons to keybr.com, and makes the settings the same on both sides."
              onClick={() => {
                run(async () => {
                  const report = await bridge.syncLessons();
                  if (report.settingsPulled > 0 || report.profileChanged) {
                    // Full reload right away, so that the new settings are
                    // used and the header shows the profile: the page still
                    // has the old ones.
                    reload();
                    return;
                  }
                  setMessage(describeSync(report));
                  setChanged(true);
                }).catch(() => {});
              }}
            />{" "}
            <Button
              disabled={busy}
              icon={<Icon shape={mdiCogSync} />}
              label="Copy settings from keybr.com"
              title="Replaces the app settings (keyboard layout, lessons, theme) with your keybr.com settings. The settings are synced automatically too; use this to take the keybr.com version of all of them."
              onClick={() => {
                run(async () => {
                  const { copied } = await bridge.copySettings();
                  if (copied) {
                    // Full reload right away: the page still holds the old
                    // settings, and would save them back over the copy on
                    // the next settings change.
                    reload();
                    return;
                  }
                  setMessage("Your keybr.com account has no saved settings.");
                }).catch(() => {});
              }}
            />{" "}
            <Button
              disabled={busy}
              icon={<Icon shape={mdiExitToApp} />}
              label="Sign out of keybr.com"
              title="Stops the syncing with keybr.com. The app keeps this profile, with its lessons: they are synced when you sign in with the account again."
              onClick={() => {
                run(async () => {
                  // The app keeps this profile: only the syncing stops.
                  setStatus(await bridge.signOut());
                }).catch(() => {});
              }}
            />
          </Para>
        </>
      )}
      {status?.state === "signed-out" && (
        <Para>
          Not signed in to keybr.com. The app keeps showing{" "}
          {profileName != null ? (
            <>
              the profile of <strong>{profileName}</strong>
            </>
          ) : (
            "its profile"
          )}
          : lessons you type now are added to it, and they are synced when you
          sign in with that account again.
        </Para>
      )}
      {(status?.state === "signed-out" || status?.state === "offline") && (
        <>
          <Para>
            <Button
              disabled={busy}
              icon={<Icon shape={mdiAccountCircle} />}
              label="Sign in to keybr.com"
              onClick={() => {
                run(() => signIn());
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
                  await signIn(link.trim());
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
          {changed && (
            <Para>
              <Button
                label="Show my profile"
                onClick={() => {
                  // Full reload, so that the new data and settings are used.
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
