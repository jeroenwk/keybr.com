import { catchError } from "@keybr/debug";
import { schedule } from "@keybr/lang";
import { type Lesson } from "@keybr/lesson";
import { type Result } from "@keybr/result";
import { useSettings } from "@keybr/settings";
import { useEffect, useState } from "react";
import { Progress } from "./state/index.ts";

/** Whether `results` is `older` with lessons added behind them. */
function extendsResults(
  older: readonly Result[],
  results: readonly Result[],
): boolean {
  return (
    results.length >= older.length &&
    older.every((result, index) => results[index] === result)
  );
}

export function useProgress(lesson: Lesson, results: readonly Result[]) {
  const { settings } = useSettings();
  // The progress whose statistics are loaded. A lesson is made from them, so
  // a new progress is only used once it has them.
  const [done, setDone] = useState<Progress | null>(null);
  const [loading, setLoading] = useState({ total: 0, current: 0 });
  // A progress takes lessons which are added as they come. Other settings,
  // another lesson or lessons which changed (the statistics of a letter were
  // removed from them) need a new one.
  const [built, setBuilt] = useState(() => ({
    settings,
    lesson,
    results,
    progress: new Progress(settings, lesson),
  }));
  let { progress } = built;
  if (
    built.settings !== settings ||
    built.lesson !== lesson ||
    !extendsResults(built.results, results)
  ) {
    progress = new Progress(settings, lesson);
    setBuilt({ settings, lesson, results, progress });
  }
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
