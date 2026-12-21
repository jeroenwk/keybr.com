import { expectType, request } from "@keybr/request";
import { type KeyResets } from "@keybr/result";

/** Talks to the server about the resets of letter statistics, replaceable in tests. */
export type KeyResetsApi = {
  readonly load: () => Promise<KeyResets>;
  readonly reset: (family: string, codePoint: number) => Promise<KeyResets>;
};

const json = request.use(expectType("application/json"));

export const serverApi: KeyResetsApi = {
  load: async () => {
    const response = await json.GET("/_/sync/key-resets").send();
    return (await response.json<{ resets: KeyResets }>()).resets;
  },
  reset: async (family, codePoint) => {
    const response = await json
      .POST("/_/sync/key-resets")
      .send({ family, codePoint });
    return (await response.json<{ resets: KeyResets }>()).resets;
  },
};
