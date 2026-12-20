import { test } from "node:test";
import { FakeIntlProvider } from "@keybr/intl";
import { type UserDetails } from "@keybr/pages-shared";
import { fireEvent, render } from "@testing-library/react";
import { deepEqual, isNotNull } from "rich-assert";
import { OnlineAccountPage, type OnlineActions } from "./OnlineAccountPage.tsx";

const user = { email: "alice@x.org" } as UserDetails;

test("sign in with a login link", async () => {
  const links: string[] = [];
  const actions = {
    signIn: async (link: string) => {
      links.push(link);
      throw new Error("Expired link");
    },
  } as unknown as OnlineActions;
  const r = render(
    <FakeIntlProvider>
      <OnlineAccountPage user={null} actions={actions} />
    </FakeIntlProvider>,
  );
  fireEvent.change(r.getByPlaceholderText("https://www.keybr.com/login/…"), {
    target: { value: " https://www.keybr.com/login/abc " },
  });
  fireEvent.click(r.getByText("Sign in"));
  isNotNull(await r.findByText("Expired link"));
  deepEqual(links, ["https://www.keybr.com/login/abc"]);
  r.unmount();
});

test("sync and sign out", async () => {
  const calls: string[] = [];
  const actions: OnlineActions = {
    signIn: async () => {},
    signOut: async () => {
      calls.push("sign-out");
    },
    sync: async () => ({ downloaded: 3, uploaded: 2 }),
  };
  const r = render(
    <FakeIntlProvider>
      <OnlineAccountPage user={user} actions={actions} />
    </FakeIntlProvider>,
  );
  isNotNull(r.queryByText("alice@x.org"));
  fireEvent.click(r.getByText("Sync now"));
  isNotNull(await r.findByText("received from keybr.com: 3", { exact: false }));
  fireEvent.click(r.getByText("Sign out"));
  deepEqual(calls, ["sign-out"]);
  r.unmount();
});
