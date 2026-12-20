import { useState } from "react";

// Kept in memory only: it survives a visit to the settings, but is off again
// after a page reload, or when someone else signs in.
let enabled = false;

/**
 * In free practice mode, the results of the lessons are neither stored nor
 * taken into account.
 */
export function useFreePractice() {
  const [value, setValue] = useState(enabled);
  return [
    value,
    (newValue: boolean) => {
      enabled = newValue;
      setValue(newValue);
    },
  ] as const;
}
