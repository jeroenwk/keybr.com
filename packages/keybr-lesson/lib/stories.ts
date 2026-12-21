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

/**
 * Returns a story which can be typed at once, while the one that was asked for
 * is being written, or null if there is none for the letters or the language.
 */
export type BuiltInStories = (request: StoryRequest) => Story | null;

/** Whether the story that was asked for is there, or why not. */
export type StoriesState =
  | { readonly type: "ready" }
  | { readonly type: "writing" }
  | { readonly type: "error"; readonly error: Error };

const ready: StoriesState = { type: "ready" };

/** A story which is typed in parts, one part per lesson. */
type Current = {
  readonly story: Story;
  readonly sentences: readonly string[];
  /** The first sentence of the part to type. */
  start: number;
  /** After the last sentence of the part to type. */
  end: number;
};

/**
 * Writing a story takes a while, but a lesson text is needed immediately.
 * So the next story is written while the current one is being typed, and there
 * are built-in stories to type until the first one is written.
 */
export class Stories {
  readonly #write: StoryWriter;
  readonly #builtIn: BuiltInStories;
  readonly #listeners = new Set<() => void>();
  readonly #previous: string[] = [];
  #key = "";
  #current: Current | null = null;
  #next: Story | null = null;
  #pending: AbortController | null = null;
  #waiting: StoryRequest | null = null; // The lesson has no written story to show.
  #state: StoriesState = ready;

  constructor(write: StoryWriter, builtIn: BuiltInStories = () => null) {
    this.#write = write;
    this.#builtIn = builtIn;
  }

  readonly subscribe = (listener: () => void): (() => void) => {
    this.#listeners.add(listener);
    return () => {
      this.#listeners.delete(listener);
    };
  };

  /** Whether the next story is written, a built-in one can be typed until then. */
  readonly getState = (): StoriesState => this.#state;

  /** The story which is being typed, or null if none. */
  readonly getCurrent = (): Story | null => this.#current?.story ?? null;

  /**
   * Returns the sentences to type in the next lesson: the next part of the
   * current story, or the beginning of the next story. A part ends with a
   * sentence and has about the given number of words, at least one sentence.
   * Returns null if there is no story to type yet, then the state tells when
   * there is. The same part is returned until it is typed, see `advance()`.
   */
  part(
    request: StoryRequest,
    words: number,
  ): { readonly story: Story; readonly sentences: readonly string[] } | null {
    this.#checkKey(request);
    let current = this.#current;
    if (current == null || current.start >= current.sentences.length) {
      const story = this.take(request);
      if (story == null) {
        if (current != null) {
          this.#current = null;
          this.#notify();
        }
        return null;
      }
      current = this.#begin(story);
    }
    const { sentences, start } = current;
    const lengths = sentences.map(countWords);
    let end = start;
    let count = 0;
    while (end < sentences.length && (end === start || count < words)) {
      count += lengths[end];
      end += 1;
    }
    // Not a tiny last part.
    const rest = lengths.slice(end).reduce((a, b) => a + b, 0);
    if (rest > 0 && rest < words / 3) {
      end = sentences.length;
    }
    current.end = end;
    return { story: current.story, sentences: sentences.slice(start, end) };
  }

  /** The last part was typed or skipped, the next part follows it. */
  advance(): void {
    if (this.#current != null) {
      this.#current.start = this.#current.end;
    }
  }

  /** Types the given story next, from its beginning. */
  load(story: Story): void {
    this.#begin(story);
  }

  #begin(story: Story): Current {
    const current: Current = {
      story,
      sentences: splitSentences(story.text.trim()).filter(
        (sentence) => sentence.trim() !== "",
      ),
      start: 0,
      end: 0,
    };
    this.#current = current;
    this.#notify();
    return current;
  }

  #checkKey(request: StoryRequest): void {
    const key = keyOf(request);
    if (this.#key !== key) {
      if (this.#key !== "") {
        // The settings were changed, the current story is not usable.
        this.#current = null;
        this.#notify();
      }
      this.#key = key;
      this.#next = null;
      this.#pending?.abort();
      this.#pending = null;
    }
  }

  /**
   * Returns the next story, and starts writing the one after that. If the next
   * story is not ready, then returns a built-in one, or null if there is none,
   * and the state tells when the next story is ready.
   */
  take(request: StoryRequest): Story | null {
    this.#checkKey(request);
    const story = this.#next;
    this.#next = null;
    if (story != null && isUsableStory(story.text, request)) {
      this.#remember(story);
      this.#waiting = null;
      this.#start(request);
      this.#setState(ready);
      return story;
    }
    const builtIn = this.#builtIn(request);
    if (builtIn != null) {
      this.#remember(builtIn);
    }
    this.#waiting = request;
    this.#start(request);
    this.#setState({ type: "writing" });
    return builtIn;
  }

  /** Tries again after an error. */
  retry(): void {
    if (this.#waiting != null) {
      this.#start(this.#waiting);
      this.#setState({ type: "writing" });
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
    this.#notify();
  }

  #notify(): void {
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

/** Whether a story has only the letters that are asked for. */
export function isUsableStory(text: string, request: StoryRequest): boolean {
  return (
    new LetterSet(request).lockedShare(
      text.normalize().toLocaleLowerCase(request.language),
    ) <= request.maxLocked
  );
}

function countWords(text: string): number {
  return text.split(/\s+/).filter((word) => /\p{L}/u.test(word)).length;
}

export function splitSentences(text: string): string[] {
  return text.split(/(?<=[.!?]["']?)\s+/);
}
