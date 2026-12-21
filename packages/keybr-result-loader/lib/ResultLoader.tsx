import { LoadingProgress, usePageData } from "@keybr/pages-shared";
import { type ReactNode, useMemo } from "react";
import { KeyResetsProvider } from "./internal/KeyResetsProvider.tsx";
import { useLoader } from "./internal/loader.ts";
import { ResultProvider } from "./internal/ResultProvider.tsx";
import { openResultStorage } from "./internal/storage.ts";
import { type ResultStorage } from "./internal/types.ts";

export function ResultLoader({
  children,
}: {
  readonly children: ReactNode;
}): ReactNode {
  const pageData = usePageData();
  const storage = useResultStorage();
  const state = useLoader(storage);
  return (
    <KeyResetsProvider
      userId={pageData.publicUser.id}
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

function useResultStorage(): ResultStorage {
  const pageData = usePageData();
  return useMemo(() => {
    const { publicUser } = pageData;
    return openResultStorage({
      type: "private",
      userId: publicUser.id,
    });
  }, [pageData]);
}
