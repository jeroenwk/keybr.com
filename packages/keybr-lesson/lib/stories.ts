import { LetterSet } from "./letterset.ts";

/** What to write a story about, and with which letters. */
export type StoryRequest = {
  readonly server: string;
  readonly model: string;
  readonly effort: string;
  readonly language: string;
  /** The approximate number of words. */
  readonly size: number;
  /** The unlocked letters. */
  readonly letters: string;
  /** The letters that are still locked, the next one to be unlocked first. */
  readonly locked: string;
  /** How many of all the letters in a story can be locked ones, 0 to 1. */
  readonly maxLocked: number;
  /** The age of the reader. */
  readonly age: number;
  /** The story has one of these themes, or any theme if empty. */
  readonly themes: readonly string[];
  /** The letter to use often. */
  readonly focus: string | null;
  /** Whether the punctuation characters are kept in the lesson text. */
  readonly punctuation: boolean;
  /** Whether locked accented letters are replaced with plain ones. */
  readonly plainAccents: boolean;
  /** Whether to check that the story makes sense. */
  readonly review: boolean;
  /** Examples of words that have only the given letters. */
  readonly words: readonly string[];
  /** The previous stories, to write something different. */
  readonly previous: readonly string[];
};

export type Story = {
  readonly text: string;
};

export type StoryWriter = (
  request: StoryRequest,
  signal: AbortSignal,
) => Promise<Story>;

export type StoriesState =
  | { readonly type: "ready" }
  | { readonly type: "writing"; readonly since: number }
  | { readonly type: "error"; readonly error: Error };

const ready: StoriesState = { type: "ready" };

/**
 * Writing a story takes a while, but a lesson text is needed immediately.
 * So the next story is written while the current one is being typed.
 */
export class Stories {
  readonly #write: StoryWriter;
  readonly #listeners = new Set<() => void>();
  readonly #previous: string[] = [];
  #key = "";
  #next: Story | null = null;
  #pending: AbortController | null = null;
  #waiting: StoryRequest | null = null; // The lesson has no story to show.
  #state: StoriesState = ready;

  constructor(write: StoryWriter) {
    this.#write = write;
  }

  readonly subscribe = (listener: () => void): (() => void) => {
    this.#listeners.add(listener);
    return () => {
      this.#listeners.delete(listener);
    };
  };

  /** Whether there is a story to type, or why not. */
  readonly getState = (): StoriesState => this.#state;

  /**
   * Returns the next story, and starts writing the one after that. Returns
   * null if the next story is not ready, then the state tells when it is.
   */
  take(request: StoryRequest): Story | null {
    const key = keyOf(request);
    if (this.#key !== key) {
      // The settings were changed.
      this.#key = key;
      this.#next = null;
      this.#pending?.abort();
      this.#pending = null;
    }
    const story = this.#next;
    this.#next = null;
    if (story != null && isUsable(story.text, request)) {
      this.#remember(story);
      this.#waiting = null;
      this.#start(request);
      this.#setState(ready);
      return story;
    }
    this.#waiting = request;
    this.#start(request);
    this.#setState({ type: "writing", since: Date.now() });
    return null;
  }

  /** Tries again after an error. */
  retry(): void {
    if (this.#waiting != null) {
      this.#start(this.#waiting);
      this.#setState({ type: "writing", since: Date.now() });
    }
  }

  #start(request: StoryRequest): void {
    if (this.#pending != null) {
      return;
    }
    const pending = (this.#pending = new AbortController());
    this.#write(
      { ...request, previous: [...this.#previous] },
      pending.signal,
    ).then(
      (story) => {
        if (this.#pending === pending) {
          this.#pending = null;
          this.#next = story;
          this.#setState(ready);
        }
      },
      (error) => {
        if (this.#pending === pending) {
          this.#pending = null;
          // If not waiting, then try again when the story is needed.
          if (this.#waiting != null) {
            this.#setState({ type: "error", error });
          }
        }
      },
    );
  }

  #remember({ text }: Story): void {
    this.#previous.push(text.substring(0, 200));
    if (this.#previous.length > 5) {
      this.#previous.shift();
    }
  }

  #setState(state: StoriesState): void {
    if (this.#state.type === state.type && state.type !== "error") {
      return;
    }
    this.#state = state;
    // Not immediately, a lesson can be created while rendering a component.
    queueMicrotask(() => {
      for (const listener of this.#listeners) {
        listener();
      }
    });
  }
}

/** A story remains usable when more letters are unlocked. */
function keyOf({
  server,
  model,
  effort,
  language,
  size,
  punctuation,
  plainAccents,
  review,
  maxLocked,
  age,
  themes,
}: StoryRequest): string {
  return JSON.stringify([
    server,
    model,
    effort,
    language,
    size,
    punctuation,
    plainAccents,
    review,
    maxLocked,
    age,
    themes,
  ]);
}

function isUsable(text: string, request: StoryRequest): boolean {
  return (
    new LetterSet(request).lockedShare(
      text.normalize().toLocaleLowerCase(request.language),
    ) <= request.maxLocked
  );
}

export function splitSentences(text: string): string[] {
  return text.split(/(?<=[.!?]["']?)\s+/);
}
