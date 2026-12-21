import { test } from "node:test";
import { FakeIntlProvider } from "@keybr/intl";
import { fireEvent, render, waitFor } from "@testing-library/react";
import { equal, isNotNull, isNull } from "rich-assert";
import {
  describeSync,
  DesktopAccountPage,
  type DesktopBridge,
  type OnlineStatus,
  type SyncReport,
} from "./DesktopAccountPage.tsx";

function fakeBridge(
  initial: OnlineStatus,
  sync: SyncReport = {
    downloaded: 3,
    toUpload: 2,
    uploaded: 2,
    uploadCancelled: false,
    settingsPulled: 0,
    settingsPushed: 0,
    profileChanged: false,
  },
) {
  const calls: string[] = [];
  let status = initial;
  const bridge: DesktopBridge = {
    onlineStatus: async () => {
      calls.push("status");
      return status;
    },
    signIn: async (url) => {
      calls.push(url ? `signIn:${url}` : "signIn");
      status = { state: "signed-in", name: "alice" };
      return status;
    },
    signOut: async () => {
      calls.push("signOut");
      status = { state: "signed-out" };
      return status;
    },
    syncLessons: async () => {
      calls.push("sync");
      return sync;
    },
    copySettings: async () => {
      calls.push("settings");
      return { copied: true };
    },
    settingsChanged: () => {},
  };
  return { bridge, calls };
}

test("outside of the desktop app", () => {
  const r = render(
    <FakeIntlProvider>
      <DesktopAccountPage bridge={null} />
    </FakeIntlProvider>,
  );

  isNotNull(
    r.queryByText("Open this page in the keybr desktop app", { exact: false }),
  );

  r.unmount();
});

test("opened from another computer, when the app is shared", () => {
  const r = render(
    <FakeIntlProvider>
      <DesktopAccountPage bridge={null} shared={true} />
    </FakeIntlProvider>,
  );

  isNotNull(r.queryByText("shared from another computer", { exact: false }));
  isNotNull(r.queryByText("managed in the keybr app", { exact: false }));
  isNull(
    r.queryByText("Open this page in the keybr desktop app", { exact: false }),
  );

  r.unmount();
});

test("sign in, sync, copy settings and sign out", async () => {
  const { bridge, calls } = fakeBridge({ state: "signed-out" });
  let reloads = 0;
  // The page as the app loads it; `reloadPage()` is what follows a reload.
  const page = () => (
    <FakeIntlProvider>
      <DesktopAccountPage
        bridge={bridge}
        reload={() => {
          reloads++;
        }}
      />
    </FakeIntlProvider>
  );
  let r = render(page());
  const reloadPage = () => {
    r.unmount();
    r = render(page());
  };

  fireEvent.click(await r.findByText("Sign in to keybr.com"));
  // Reloaded, so that the header shows the keybr.com account.
  await waitFor(() => {
    equal(reloads, 1);
  });
  reloadPage();
  await r.findByText("alice");

  fireEvent.click(r.getByText("Sync with keybr.com"));
  await r.findByText(
    "Added 3 lessons from keybr.com to the app. Uploaded 2 lessons to keybr.com.",
  );
  isNotNull(r.queryByText("Show my profile"));
  equal(reloads, 1); // A sync that changes no profile and no setting stays.

  // The page reloads at once, so that the old settings it holds are never
  // saved back over the copied ones.
  fireEvent.click(r.getByText("Copy settings from keybr.com"));
  await waitFor(() => {
    equal(reloads, 2);
  });
  reloadPage();

  fireEvent.click(await r.findByText("Sign out of keybr.com"));
  // The app keeps this profile: the page is not reloaded.
  await r.findByText("Sign in to keybr.com");
  await r.findByText("Not signed in to keybr.com.", { exact: false });
  equal(reloads, 2);

  // Only a reload asks for the status again.
  equal(calls.join(","), "status,signIn,status,sync,settings,status,signOut");

  r.unmount();
});

test("signed out: the app keeps showing the profile of the account", async () => {
  const { bridge } = fakeBridge({ state: "signed-out" });
  const r = render(
    <FakeIntlProvider>
      <DesktopAccountPage bridge={bridge} profileName="alice" />
    </FakeIntlProvider>,
  );

  equal(
    (await r.findByText("Not signed in to keybr.com.", { exact: false }))
      .textContent,
    "Not signed in to keybr.com. The app keeps showing the profile of alice: " +
      "lessons you type now are added to it, and they are synced when you " +
      "sign in with that account again.",
  );
  isNotNull(
    r.getByText("Each keybr.com account has its own profile", { exact: false }),
  );

  r.unmount();
});

test("sign in with a login link from an e-mail", async () => {
  const { bridge, calls } = fakeBridge({ state: "signed-out" });
  let reloads = 0;
  const page = () => (
    <FakeIntlProvider>
      <DesktopAccountPage
        bridge={bridge}
        reload={() => {
          reloads++;
        }}
      />
    </FakeIntlProvider>
  );
  const r = render(page());

  const input = await r.findByPlaceholderText("https://www.keybr.com/login/…");
  fireEvent.change(input, {
    target: { value: " https://www.keybr.com/login/abc " },
  });
  fireEvent.click(r.getByText("Use login link"));
  await waitFor(() => {
    equal(reloads, 1); // The header shows the keybr.com account.
  });

  equal(calls.join(","), "status,signIn:https://www.keybr.com/login/abc");

  r.unmount();
});

test("show when keybr.com cannot be reached", async () => {
  const { bridge } = fakeBridge({ state: "offline", message: "no network" });
  const r = render(
    <FakeIntlProvider>
      <DesktopAccountPage bridge={bridge} />
    </FakeIntlProvider>,
  );

  await r.findByText("keybr.com cannot be reached right now", {
    exact: false,
  });
  isNotNull(r.queryByText("Sign in to keybr.com"));

  r.unmount();
});

test("describe sync results", () => {
  equal(
    describeSync({
      downloaded: 0,
      toUpload: 0,
      uploaded: 0,
      uploadCancelled: false,
      settingsPulled: 0,
      settingsPushed: 0,
      profileChanged: false,
    }),
    "No new lessons on keybr.com. keybr.com already has all lessons from the app.",
  );
  equal(
    describeSync({
      downloaded: 1,
      toUpload: 4,
      uploaded: 0,
      uploadCancelled: true,
      settingsPulled: 0,
      settingsPushed: 0,
      profileChanged: false,
    }),
    "Added 1 lesson from keybr.com to the app. " +
      "4 lessons from the app were not uploaded; sync again to upload them.",
  );
  equal(
    describeSync({
      downloaded: 0,
      toUpload: 1,
      uploaded: 1,
      uploadCancelled: false,
      settingsPulled: 2,
      settingsPushed: 1,
      profileChanged: false,
    }),
    "No new lessons on keybr.com. Uploaded 1 lesson to keybr.com. " +
      "Took 2 settings from keybr.com. Sent 1 setting to keybr.com.",
  );
});

test("a sync that takes settings from keybr.com reloads the page", async () => {
  const { bridge } = fakeBridge(
    { state: "signed-in", name: "alice" },
    {
      downloaded: 0,
      toUpload: 0,
      uploaded: 0,
      uploadCancelled: false,
      settingsPulled: 2,
      settingsPushed: 1,
      profileChanged: false,
    },
  );
  let reloads = 0;
  const r = render(
    <FakeIntlProvider>
      <DesktopAccountPage
        bridge={bridge}
        reload={() => {
          reloads++;
        }}
      />
    </FakeIntlProvider>,
  );

  // The page holds the old settings, and would save them over the new ones.
  fireEvent.click(await r.findByText("Sync with keybr.com"));
  await waitFor(() => {
    equal(reloads, 1);
  });
  isNull(r.queryByText("Show my profile"));

  r.unmount();
});

test("a sync that makes the profile the keybr.com account's reloads the page", async () => {
  const { bridge } = fakeBridge(
    { state: "signed-in", name: "alice" },
    {
      downloaded: 0,
      toUpload: 0,
      uploaded: 0,
      uploadCancelled: false,
      settingsPulled: 0,
      settingsPushed: 0,
      profileChanged: true,
    },
  );
  let reloads = 0;
  const r = render(
    <FakeIntlProvider>
      <DesktopAccountPage
        bridge={bridge}
        reload={() => {
          reloads++;
        }}
      />
    </FakeIntlProvider>,
  );

  // The header of this page still shows the previous profile.
  fireEvent.click(await r.findByText("Sync with keybr.com"));
  await waitFor(() => {
    equal(reloads, 1);
  });
  isNull(r.queryByText("Show my profile"));

  r.unmount();
});

test("show sync errors", async () => {
  const { bridge } = fakeBridge({ state: "signed-in", name: "alice" });
  const failing: DesktopBridge = {
    ...bridge,
    syncLessons: async () => {
      throw new Error("Upload to keybr.com failed (HTTP 500)");
    },
  };
  const r = render(
    <FakeIntlProvider>
      <DesktopAccountPage bridge={failing} />
    </FakeIntlProvider>,
  );

  fireEvent.click(await r.findByText("Sync with keybr.com"));
  await r.findByText(
    "Something went wrong: Upload to keybr.com failed (HTTP 500)",
  );

  r.unmount();
});
