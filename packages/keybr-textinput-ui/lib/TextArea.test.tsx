import { test } from "node:test";
import { textDisplaySettings, toLine } from "@keybr/textinput";
import { fireEvent, render, waitFor } from "@testing-library/react";
import { act } from "react";
import { IntlProvider } from "react-intl";
import { equal, isNotNull, isNull } from "rich-assert";
import { TextArea } from "./TextArea.tsx";

const INACTIVE = "Click or press Enter to activate...";
const messages = { t_Click_or_press_Enter_: INACTIVE };

const sleep = (ms: number) =>
  act(async () => {
    await new Promise((resolve) => setTimeout(resolve, ms));
  });

test("render empty text", () => {
  const r = render(
    <IntlProvider locale="en">
      <TextArea
        settings={textDisplaySettings}
        lines={{ text: "", lines: [] }}
      />
    </IntlProvider>,
  );

  equal(r.container.textContent, "");

  r.unmount();
});

test("render simple text", () => {
  const r = render(
    <IntlProvider locale="en">
      <TextArea
        settings={textDisplaySettings}
        lines={{ text: "abcxyz", lines: [toLine("abc"), toLine("xyz")] }}
      />
    </IntlProvider>,
  );

  equal(r.container.textContent, "abcxyz");

  r.unmount();
});

test("render styled text", () => {
  const r = render(
    <IntlProvider locale="en">
      <TextArea
        settings={textDisplaySettings}
        lines={{
          text: "abcxyz",
          lines: [
            toLine({ text: "abc", cls: "keyword" }),
            toLine({ text: "xyz", cls: "comment" }),
          ],
        }}
      />
    </IntlProvider>,
  );

  equal(r.container.textContent, "abcxyz");

  r.unmount();
});

test("render text with line template", () => {
  const r = render(
    <IntlProvider locale="en">
      <TextArea
        settings={textDisplaySettings}
        lines={{ text: "abcxyz", lines: [toLine("abc"), toLine("xyz")] }}
        lineTemplate={({ children }) => <div>[{children}]</div>}
      />
    </IntlProvider>,
  );

  equal(r.container.textContent, "[abc][xyz]");

  r.unmount();
});

function renderTextArea() {
  const r = render(
    <IntlProvider locale="en" messages={messages}>
      <TextArea
        settings={textDisplaySettings}
        lines={{ text: "abc", lines: [toLine("abc")] }}
      />
    </IntlProvider>,
  );
  // The typing input focuses itself when it mounts.
  return {
    message: () => r.queryByText(INACTIVE),
    blur: () =>
      act(() => {
        r.container.querySelector("textarea")!.blur();
      }),
    focus: () =>
      act(() => {
        r.container.querySelector("textarea")!.focus();
      }),
    unmount: () => r.unmount(),
  };
}

test("the inactive message waits a moment after the focus is gone", async () => {
  const r = renderTextArea();

  isNull(r.message());

  // The focus is gone: shown after a moment, not at once.
  await r.blur();
  isNull(r.message());
  await waitFor(() => {
    isNotNull(r.message());
  });

  await r.focus();
  isNull(r.message());

  r.unmount();
});

test("no inactive message while a button is pressed that gives the focus back", async () => {
  const r = renderTextArea();

  // Mouse down on a button: the browser takes the focus from the typing area.
  fireEvent.mouseDown(window);
  await r.blur();
  // Not even when the button is held down for a while.
  await sleep(400);
  isNull(r.message());

  // Released: the click gives the focus back before the message would appear.
  fireEvent.mouseUp(window);
  await r.focus();
  await sleep(400);
  isNull(r.message());

  r.unmount();
});
