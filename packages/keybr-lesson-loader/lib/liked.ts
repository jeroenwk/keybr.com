import { expectType, request } from "@keybr/request";

/** A story that the user liked, to type it again later. */
export type LikedStory = {
  readonly id: string;
  readonly text: string;
  readonly language: string;
  /** When it was liked, in milliseconds since the epoch. */
  readonly time: number;
};

export type LikedStoriesState = {
  /** The liked stories, newest first, or null if not loaded yet. */
  readonly stories: readonly LikedStory[] | null;
  readonly error: string | null;
};

/** Talks to the server, replaceable in tests. */
export type LikedStoriesApi = {
  readonly list: () => Promise<readonly LikedStory[]>;
  readonly add: (
    text: string,
    language: string,
  ) => Promise<readonly LikedStory[]>;
  readonly remove: (id: string) => Promise<readonly LikedStory[]>;
};

type Stories = { readonly stories: readonly LikedStory[] };

const json = request.use(expectType("application/json"));

export const serverApi: LikedStoriesApi = {
  list: async () => {
    const response = await json.GET("/_/ai/liked").send();
    return (await response.json<Stories>()).stories;
  },
  add: async (text, language) => {
    const response = await json.POST("/_/ai/liked").send({ text, language });
    return (await response.json<Stories>()).stories;
  },
  remove: async (id) => {
    const response = await json
      .DELETE(`/_/ai/liked/${encodeURIComponent(id)}`)
      .send();
    return (await response.json<Stories>()).stories;
  },
};

/** The liked stories of the user, kept on the server. */
export class LikedStories {
  readonly #api: LikedStoriesApi;
  readonly #listeners = new Set<() => void>();
  #state: LikedStoriesState = { stories: null, error: null };
  #loading = false;

  constructor(api: LikedStoriesApi = serverApi) {
    this.#api = api;
  }

  readonly subscribe = (listener: () => void): (() => void) => {
    this.#listeners.add(listener);
    return () => {
      this.#listeners.delete(listener);
    };
  };

  readonly getState = (): LikedStoriesState => this.#state;

  /** Loads the stories from the server, once. */
  load(): void {
    if (this.#state.stories == null && !this.#loading) {
      this.#loading = true;
      this.#update(this.#api.list()).finally(() => {
        this.#loading = false;
      });
    }
  }

  /** Returns the liked story with the given text, if any. */
  find(text: string): LikedStory | null {
    return this.#state.stories?.find((story) => story.text === text) ?? null;
  }

  like(text: string, language: string): Promise<void> {
    return this.#update(this.#api.add(text, language));
  }

  unlike(id: string): Promise<void> {
    return this.#update(this.#api.remove(id));
  }

  async #update(promise: Promise<readonly LikedStory[]>): Promise<void> {
    try {
      this.#setState({ stories: await promise, error: null });
    } catch (err: any) {
      this.#setState({ ...this.#state, error: String(err.message ?? err) });
    }
  }

  #setState(state: LikedStoriesState): void {
    this.#state = state;
    for (const listener of this.#listeners) {
      listener();
    }
  }
}

/** Shared by the practice page and the settings. */
export const likedStories = new LikedStories();
