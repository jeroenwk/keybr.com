import { test } from "node:test";
import { FakeIntlProvider, PreferredLocaleContext } from "@keybr/intl";
import { PageDataContext } from "@keybr/pages-shared";
import { fireEvent, render } from "@testing-library/react";
import { MemoryRouter } from "react-router";
import { isFalse, isNotNull } from "rich-assert";
import { NavMenu } from "./NavMenu.tsx";

function renderNavMenu() {
  return render(
    <PageDataContext.Provider
      value={{
        base: "https://www.keybr.com/",
        locale: "en",
        user: null,
        publicUser: {
          id: "userId",
          name: "userName",
          imageUrl: "imageUrl",
          premium: false,
        },
        settings: null,
      }}
    >
      <PreferredLocaleContext.Provider value="pl">
        <FakeIntlProvider>
          <MemoryRouter>
            <NavMenu currentPath="/page" />
          </MemoryRouter>
        </FakeIntlProvider>
      </PreferredLocaleContext.Provider>
    </PageDataContext.Provider>,
  );
}

test("render", () => {
  const r = renderNavMenu();

  isNotNull(r.queryByText("userName"));
  isNotNull(r.queryByText("Polski"));
  isNotNull(r.queryByText("English"));

  r.unmount();
});

test("a mouse click on the header keeps the focus in the typing area", () => {
  const r = renderNavMenu();

  // The browser moves the focus on mouse down, unless the default is prevented.
  isFalse(fireEvent.mouseDown(r.getByText("Practice")));
  isFalse(fireEvent.mouseDown(r.getByText("userName")));

  r.unmount();
});
