import { test } from "node:test";
import { type KeyResets, useKeyResets } from "@keybr/result";
import { act, render } from "@testing-library/react";
import { type ReactNode } from "react";
import { equal } from "rich-assert";
import { type KeyResetsApi } from "./keyresets.ts";
import { KeyResetsProvider } from "./KeyResetsProvider.tsx";

function fakeApi(initial: KeyResets) {
  const calls: [string, number][] = [];
  let resets = initial;
  const api: KeyResetsApi = {
    load: async () => resets,
    reset: async (family, codePoint) => {
      calls.push([family, codePoint]);
      resets = { ...resets, [family]: { [codePoint]: 2000 } };
      return resets;
    },
  };
  return { api, calls };
}

function Client(): ReactNode {
  const { keyResets, canResetKeyStats, resetKeyStats } = useKeyResets();
  return (
    <>
      <span title="resets">{JSON.stringify(keyResets)}</span>
      <span title="can">{String(canResetKeyStats)}</span>
      <button
        title="reset"
        onClick={() => {
          resetKeyStats("dvorak", 98).catch(() => {});
        }}
      />
    </>
  );
}

test("a signed-in user gets their resets from the server", async () => {
  const { api } = fakeApi({ qwerty: { 97: 1000 } });
  const r = render(
    <KeyResetsProvider userId="id" api={api}>
      <Client />
    </KeyResetsProvider>,
  );

  equal((await r.findByTitle("resets")).textContent, '{"qwerty":{"97":1000}}');
  equal(r.getByTitle("can").textContent, "true");

  r.unmount();
});

test("reset a letter", async () => {
  const { api, calls } = fakeApi({});
  const r = render(
    <KeyResetsProvider userId="id" api={api}>
      <Client />
    </KeyResetsProvider>,
  );
  await r.findByTitle("resets");

  await act(async () => {
    r.getByTitle("reset").click();
  });

  equal((await r.findByTitle("resets")).textContent, '{"dvorak":{"98":2000}}');
  equal(calls.length, 1);
  equal(calls[0][0], "dvorak");
  equal(calls[0][1], 98);

  r.unmount();
});

test("an anonymous user has no resets, and cannot reset", async () => {
  const { api, calls } = fakeApi({ qwerty: { 97: 1000 } });
  const r = render(
    <KeyResetsProvider userId={null} api={api}>
      <Client />
    </KeyResetsProvider>,
  );

  equal(r.getByTitle("resets").textContent, "{}");
  equal(r.getByTitle("can").textContent, "false");
  await act(async () => {
    r.getByTitle("reset").click();
  });
  equal(calls.length, 0);
  equal(r.getByTitle("resets").textContent, "{}");

  r.unmount();
});

test("when the resets cannot be loaded, there are none", async (ctx) => {
  ctx.mock.method(console, "error", () => {});
  const api: KeyResetsApi = {
    load: async () => {
      throw new Error("HTTP 404");
    },
    reset: async () => ({}),
  };
  const r = render(
    <KeyResetsProvider userId="id" api={api}>
      <Client />
    </KeyResetsProvider>,
  );

  equal((await r.findByTitle("resets")).textContent, "{}");

  r.unmount();
});

test("waits for the resets once the page is loaded", async () => {
  let finish!: (resets: KeyResets) => void;
  const api: KeyResetsApi = {
    load: () => new Promise((resolve) => (finish = resolve)),
    reset: async () => ({}),
  };
  const r = render(
    <KeyResetsProvider userId="id" api={api} waiting={true}>
      <Client />
    </KeyResetsProvider>,
  );

  // The page is loading anyway: shown at once.
  equal(r.getByTitle("resets").textContent, "{}"); // From the default context.

  // The page is loaded, the resets are not: the page waits.
  r.rerender(
    <KeyResetsProvider userId="id" api={api} waiting={false}>
      <Client />
    </KeyResetsProvider>,
  );
  equal(r.queryByTitle("resets"), null);

  await act(async () => {
    finish({ qwerty: { 97: 1000 } });
  });

  equal((await r.findByTitle("resets")).textContent, '{"qwerty":{"97":1000}}');

  r.unmount();
});
