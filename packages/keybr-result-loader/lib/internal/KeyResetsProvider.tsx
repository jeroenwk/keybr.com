import { LoadingProgress } from "@keybr/pages-shared";
import {
  type KeyResets,
  KeyResetsContext,
  type KeyResetsContextProps,
} from "@keybr/result";
import { type ReactNode, useEffect, useState } from "react";
import { catchError } from "./debug.tsx";
import { type KeyResetsApi, serverApi } from "./keyresets.ts";

/** Nothing is reset, and nothing can be: for an anonymous user. */
const noResets: KeyResetsContextProps = {
  keyResets: {},
  canResetKeyStats: false,
  resetKeyStats: async () => {},
};

/**
 * Provides when the statistics of letters were reset, see `useKeyResets()`.
 * A signed-in user (`userId`) has them on the server; an anonymous user has
 * none and cannot reset. When they cannot be loaded, there are none.
 *
 * A page waits until they are loaded, as its statistics are built from them.
 * While `waiting` is true the children are shown as they are (a page which is
 * loading anyway), and the resets are loaded in the meantime.
 */
export function KeyResetsProvider({
  userId,
  waiting = false,
  api = serverApi,
  children,
}: {
  readonly userId: string | null;
  readonly waiting?: boolean;
  readonly api?: KeyResetsApi;
  readonly children: ReactNode;
}): ReactNode {
  const [keyResets, setKeyResets] = useState<KeyResets | null>(null);
  useEffect(() => {
    if (userId == null) {
      return;
    }
    let didCancel = false;
    api.load().then(
      (value) => {
        if (!didCancel) {
          setKeyResets(value);
        }
      },
      (err) => {
        catchError(err);
        if (!didCancel) {
          setKeyResets({});
        }
      },
    );
    return () => {
      didCancel = true;
    };
  }, [userId, api]);
  if (userId == null) {
    return (
      <KeyResetsContext.Provider value={noResets}>
        {children}
      </KeyResetsContext.Provider>
    );
  }
  if (waiting) {
    return children;
  }
  if (keyResets == null) {
    return <LoadingProgress />;
  }
  return (
    <KeyResetsContext.Provider
      value={{
        keyResets,
        canResetKeyStats: true,
        resetKeyStats: async (family, codePoint) => {
          setKeyResets(await api.reset(family, codePoint));
        },
      }}
    >
      {children}
    </KeyResetsContext.Provider>
  );
}
