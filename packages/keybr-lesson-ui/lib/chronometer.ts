/**
 * Measures the time of a lesson, from the first key to the last one.
 * The measured time stays available until the next lesson is started.
 */
export class Chronometer {
  readonly #listeners = new Set<() => void>();
  #running = false;
  /** When the first key was hit, in event time and in clock time. */
  #startEvent = 0;
  #startClock = 0;
  #time = 0;

  get running(): boolean {
    return this.#running;
  }

  /** The elapsed time, in milliseconds. */
  get time(): number {
    return this.#running ? performance.now() - this.#startClock : this.#time;
  }

  /** Starts from zero, unless already running. */
  start(timeStamp: number): void {
    if (!this.#running) {
      this.#running = true;
      this.#startEvent = timeStamp;
      this.#startClock = performance.now();
      this.#time = 0;
      this.#notify();
    }
  }

  /** Stops, and keeps the time between the first and the last key. */
  stop(timeStamp: number): void {
    if (this.#running) {
      this.#running = false;
      this.#time = Math.max(0, timeStamp - this.#startEvent);
      this.#notify();
    }
  }

  /**
   * Goes back to zero if the current lesson is abandoned. Keeps the time of
   * the last finished lesson.
   */
  reset(): void {
    if (this.#running) {
      this.#running = false;
      this.#time = 0;
      this.#notify();
    }
  }

  readonly subscribe = (listener: () => void): (() => void) => {
    this.#listeners.add(listener);
    return () => {
      this.#listeners.delete(listener);
    };
  };

  #notify(): void {
    for (const listener of this.#listeners) {
      listener();
    }
  }
}

/** Formats milliseconds as minutes, seconds and tenths, such as `1:05.3`. */
export function formatChronometer(time: number): string {
  const tenths = Math.floor(time / 100);
  const minutes = Math.floor(tenths / 600);
  const seconds = String(Math.floor(tenths / 10) % 60).padStart(2, "0");
  return `${minutes}:${seconds}.${tenths % 10}`;
}
