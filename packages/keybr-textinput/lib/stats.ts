import { Histogram } from "./histogram.ts";
import { type Step } from "./textinput.ts";

export type Stats = {
  readonly time: number;
  readonly speed: number;
  readonly length: number;
  readonly errors: number;
  readonly accuracy: number;
  readonly histogram: Histogram;
};

/**
 * Statistics of the typed text.
 *
 * `isMeasured` tells which steps count, by their index. The others (locked
 * letters) give no length, no errors and no samples, and the time spent on
 * them is left out of the total time.
 */
export function makeStats(
  steps: readonly Step[],
  isMeasured: (index: number) => boolean = () => true,
): Stats {
  const measured: Step[] = [];
  const unmeasured: Step[] = [];
  steps.forEach((step, index) => {
    (isMeasured(index) ? measured : unmeasured).push(step);
  });
  if (measured.length >= 2) {
    const { timeStamp: startedAt } = measured.at(0)!;
    const { timeStamp: endedAt } = measured.at(-1)!;
    const { length } = measured;
    const time = Math.max(
      Math.round(endedAt - startedAt) -
        totalTime(unmeasured, startedAt, endedAt),
      0,
    );
    const speed = computeSpeed(length, time);
    const errors = countErrors(measured);
    const accuracy = (length - errors) / length;
    return {
      time,
      speed,
      length,
      errors,
      accuracy,
      histogram: Histogram.from(measured.slice(1)), // The trigger step is ignored.
    };
  } else {
    return {
      time: 0,
      speed: 0,
      length: 0,
      errors: 0,
      accuracy: 0,
      histogram: Histogram.empty,
    };
  }
}

/** The time spent on the steps typed between `startedAt` and `endedAt`. */
function totalTime(
  steps: readonly Step[],
  startedAt: number,
  endedAt: number,
): number {
  let time = 0;
  for (const step of steps) {
    if (step.timeStamp > startedAt && step.timeStamp <= endedAt) {
      time += step.timeToType;
    }
  }
  return time;
}

export function countErrors(steps: readonly Step[]): number {
  let errors = 0;
  for (const item of steps) {
    if (item.typo) {
      errors += 1;
    }
  }
  return errors;
}

export function computeSpeed(length: number, time: number): number {
  return time > 0 ? (length / (time / 1000)) * 60 : 0;
}
