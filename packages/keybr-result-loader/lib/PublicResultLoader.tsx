import {
  LoadingProgress,
  type NamedUser,
  PageDataContext,
} from "@keybr/pages-shared";
import { type ReactNode, useContext, useMemo } from "react";
import { KeyResetsProvider } from "./internal/KeyResetsProvider.tsx";
import { useLoader } from "./internal/loader.ts";
import { ResultProvider } from "./internal/ResultProvider.tsx";
import { openResultStorage } from "./internal/storage.ts";
import { type ResultStorage } from "./internal/types.ts";

export function PublicResultLoader({
  user,
  children,
}: {
  readonly user: NamedUser;
  readonly children: ReactNode;
}): ReactNode {
  const storage = useResultStorage(user.id);
  const state = useLoader(storage);
  return (
    <KeyResetsProvider
      userId={useOwnUserId(user)}
      waiting={state.type === "loading"}
    >
      {state.type === "loading" ? (
        <LoadingProgress total={state.total} current={state.current} />
      ) : (
        <ResultProvider storage={storage} initialResults={state.results}>
          {children}
        </ResultProvider>
      )}
    </KeyResetsProvider>
  );
}

/**
 * The user of the profile, when it is the signed-in user: only then are the
 * resets of their letter statistics known.
 */
function useOwnUserId(user: NamedUser): string | null {
  const pageData = useContext(PageDataContext);
  return pageData?.user != null && pageData.user.id === user.id
    ? user.id
    : null;
}

function useResultStorage(userId: string): ResultStorage {
  return useMemo(() => openResultStorage({ type: "public", userId }), [userId]);
}
