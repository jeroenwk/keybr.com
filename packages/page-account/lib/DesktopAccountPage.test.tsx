import { test } from "node:test";
import { FakeIntlProvider } from "@keybr/intl";
import { fireEvent, render } from "@testing-library/react";
import { equal, isNotNull } from "rich-assert";
import {
  DesktopAccountPage,
  type DesktopBridge,
  type OnlineStatus,
} from "./DesktopAccountPage.tsx";

function fakeBridge(initial: OnlineStatus) {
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
    importFromOnline: async () => {
      calls.push("import");
      return { received: 5, imported: 3, skipped: 2, settings: true };
    },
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

test("sign in, import and sign out", async () => {
  const { bridge, calls } = fakeBridge({ state: "signed-out" });
  const r = render(
    <FakeIntlProvider>
      <DesktopAccountPage bridge={bridge} />
    </FakeIntlProvider>,
  );

  fireEvent.click(await r.findByText("Sign in to keybr.com"));
  await r.findByText("alice");

  fireEvent.click(r.getByText("Import from keybr.com"));
  await r.findByText(
    "Imported 3 lessons (2 were already here) and your settings.",
  );
  isNotNull(r.queryByText("Show my profile"));

  fireEvent.click(r.getByText("Sign out of keybr.com"));
  await r.findByText("Sign in to keybr.com");

  equal(calls.join(","), "status,signIn,import,signOut");

  r.unmount();
});

test("sign in with a login link from an e-mail", async () => {
  const { bridge, calls } = fakeBridge({ state: "signed-out" });
  const r = render(
    <FakeIntlProvider>
      <DesktopAccountPage bridge={bridge} />
    </FakeIntlProvider>,
  );

  const input = await r.findByPlaceholderText("https://www.keybr.com/login/…");
  fireEvent.change(input, {
    target: { value: " https://www.keybr.com/login/abc " },
  });
  fireEvent.click(r.getByText("Use login link"));
  await r.findByText("alice");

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
