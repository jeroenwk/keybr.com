import { catchError } from "@keybr/debug";
import { schedule } from "@keybr/lang";
import { type Lesson } from "@keybr/lesson";
import { type KeyResets, type Result } from "@keybr/result";
import { useSettings } from "@keybr/settings";
import { useEffect, useMemo, useState } from "react";
import { Progress } from "./state/index.ts";

export function useProgress(
  lesson: Lesson,
  results: readonly Result[],
  keyResets: KeyResets,
) {
  const { settings } = useSettings();
  // The progress whose statistics are loaded. A lesson is made from them, so
  // a new progress (other settings, another lesson, a letter reset) is only
  // used once it has them.
  const [done, setDone] = useState<Progress | null>(null);
  const [loading, setLoading] = useState({ total: 0, current: 0 });
  const progress = useMemo(
    () => new Progress(settings, lesson, keyResets),
    [settings, lesson, keyResets],
  );
  useEffect(() => {
    // Populating the progress object can take a long time, so we do this
    // asynchronously, interleaved with the browser event loop to avoid
    // freezing of the UI.
    const controller = new AbortController();
    const { signal } = controller;
    schedule(progress.seedAsync(lesson.filter(results), setLoading), { signal })
      .then(() => setDone(progress))
      .catch(catchError);
    return () => {
      controller.abort();
    };
  }, [progress, lesson, results]);
  return [done === progress ? progress : null, loading] as const;
}
