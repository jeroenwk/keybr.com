import { Histogram, type Sample } from "@keybr/textinput";
import { Result } from "./result.ts";

/**
 * When the statistics of letters were reset, by keyboard layout family and by
 * letter (its code point): the time of the reset. A lesson typed before it
 * must not give the letter any statistics: `applyKeyResets()` empties the data
 * of the letter in such a lesson.
 */
export type KeyResets = Readonly<
  Record<string, Readonly<Record<number, number>>>
>;

/**
 * The time to remember for a reset of the statistics of a letter which
 * happens now. The time of a lesson is stored with a precision of seconds, so
 * it is rounded up to the next one: every lesson there is now, comes before it.
 */
export function resetTime(now: number = Date.now()): number {
  return Math.ceil(now / 1000) * 1000;
}

const isEmpty = ({ hitCount, missCount, timeToType }: Sample): boolean =>
  hitCount === 0 && missCount === 0 && timeToType === 0;

/**
 * The lesson with the data of the letters whose statistics were reset emptied,
 * for a lesson typed before their reset. Nothing is left to compute statistics
 * of these letters from, in this lesson.
 *
 * The lesson keeps its own numbers (its length, time, errors, complexity and
 * score): it stays valid and counts for the history and the high scores as it
 * did. Returns the lesson itself when there is nothing to change.
 */
export function applyKeyResets(result: Result, resets: KeyResets): Result {
  const since = resets[result.layout.family];
  if (since == null) {
    return result;
  }
  let changed = false;
  const samples = [...result.histogram].map((sample) => {
    const time = since[sample.codePoint];
    if (time != null && result.timeStamp < time && !isEmpty(sample)) {
      changed = true;
      return {
        codePoint: sample.codePoint,
        hitCount: 0,
        missCount: 0,
        timeToType: 0,
      };
    }
    return sample;
  });
  return changed
    ? new Result(
        result.layout,
        result.textType,
        result.timeStamp,
        result.length,
        result.time,
        result.errors,
        new Histogram(samples),
      )
    : result;
}
