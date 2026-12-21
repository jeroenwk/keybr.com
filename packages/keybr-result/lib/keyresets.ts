import { createContext, useContext } from "react";
import { type KeyResets } from "./keystats.ts";

export type KeyResetsContextProps = {
  /** When the statistics of letters were reset, see `KeyResets`. */
  readonly keyResets: KeyResets;
  /**
   * Resets the statistics of a letter of a keyboard layout family: lessons
   * typed before now no longer count for it. Resolves when the page has the
   * new resets.
   */
  readonly resetKeyStats: (family: string, codePoint: number) => Promise<void>;
  /** Whether the statistics can be reset: only for a signed-in user. */
  readonly canResetKeyStats: boolean;
};

/**
 * Nothing is reset and nothing can be: for tests, and for pages which do not
 * come from a result loader.
 */
export const KeyResetsContext = createContext<KeyResetsContextProps>({
  keyResets: {},
  resetKeyStats: async () => {},
  canResetKeyStats: false,
});

export function useKeyResets(): KeyResetsContextProps {
  return useContext(KeyResetsContext);
}
