import { createContext, useContext } from "react";
import { type Result } from "./result.ts";

export type ResultContextProps = {
  readonly results: readonly Result[];
  readonly appendResults: (newResults: readonly Result[]) => void;
  /**
   * Replaces the lessons with the given ones: the same lessons, changed
   * elsewhere (as by the reset of the statistics of a letter).
   */
  readonly replaceResults: (results: readonly Result[]) => void;
  readonly clearResults: () => void;
};

export const ResultContext = createContext<ResultContextProps>(null!);

export function useResults(): ResultContextProps {
  const value = useContext(ResultContext);
  if (value == null) {
    throw new Error(
      process.env.NODE_ENV !== "production"
        ? "ResultContext is missing"
        : undefined,
    );
  }
  return value;
}
