import { body, controller, http, pathParam } from "@fastr/controller";
import { Context } from "@fastr/core";
import { ApplicationError } from "@fastr/errors";
import { injectable } from "@fastr/invert";
import { type RouterState } from "@fastr/middleware-router";
import { loadWordList } from "@keybr/content-words";
import { Language } from "@keybr/keyboard";
import { AiEffort, AiModel, AiServer, storyThemes } from "@keybr/lesson";
import { z } from "zod";
import { type AuthState } from "../auth/index.ts";
import { zod } from "../auth/zod.ts";
import { makeChat } from "./client.ts";
import { ApiKeysDatabase } from "./keys.ts";
import { LikedStoriesDatabase } from "./liked.ts";
import { writeStory } from "./story.ts";

const ids = (all: Iterable<{ readonly id: string }>) =>
  z.enum([...all].map(({ id }) => id) as [string, ...string[]]);

const TKey = z.object({
  server: ids(AiServer.ALL),
  // Visible ASCII characters, which are safe in an HTTP header.
  key: z
    .string()
    .trim()
    .max(512)
    .regex(/^[!-~]+$/)
    .nullable(),
});
type TKey = z.infer<typeof TKey>;
const PKey = zod(TKey, () => {
  throw new ApplicationError("This is not an API key");
});

const TStory = z.object({
  server: ids(AiServer.ALL),
  model: ids(AiModel.ALL),
  effort: ids(AiEffort.ALL),
  language: ids(Language.ALL),
  size: z.number().int().min(20).max(1000),
  letters: z.string().min(1).max(256),
  focus: z.string().max(4).nullable(),
  punctuation: z.boolean(),
  plainAccents: z.boolean(),
  review: z.boolean(),
  locked: z.string().max(256),
  maxLocked: z.number().min(0).max(0.5),
  age: z.number().int().min(4).max(99),
  themes: z.array(z.enum(storyThemes)).max(storyThemes.length),
  words: z.array(z.string().max(64)).max(500),
  previous: z.array(z.string().max(200)).max(5),
});
type TStory = z.infer<typeof TStory>;

const TLiked = z.object({
  text: z.string().trim().min(1).max(20_000),
  language: ids(Language.ALL),
});
type TLiked = z.infer<typeof TLiked>;

/** Stories written by an AI model, with the API key of the user. */
@injectable()
@controller()
export class Controller {
  constructor(
    readonly keys: ApiKeysDatabase,
    readonly liked: LikedStoriesDatabase,
  ) {}

  /** Tells which keys are saved. The keys itself are never sent back. */
  @http.GET("/_/ai/keys")
  async getKeys(ctx: Context<RouterState & AuthState>) {
    const { id } = ctx.state.requireUser();
    ctx.response.body = { servers: Object.keys(await this.keys.get(id!)) };
    ctx.response.headers.set("Cache-Control", "private, no-cache");
  }

  @http.PUT("/_/ai/keys")
  async putKey(
    ctx: Context<RouterState & AuthState>,
    @body.json(PKey, { maxLength: 4096 }) { server, key }: TKey,
  ) {
    const { id } = ctx.state.requireUser();
    await this.keys.set(id!, server, key);
    ctx.response.body = { servers: Object.keys(await this.keys.get(id!)) };
  }

  /** The liked stories, newest first. */
  @http.GET("/_/ai/liked")
  async getLiked(ctx: Context<RouterState & AuthState>) {
    const { id } = ctx.state.requireUser();
    ctx.response.body = { stories: await this.liked.get(id!) };
    ctx.response.headers.set("Cache-Control", "private, no-cache");
  }

  @http.POST("/_/ai/liked")
  async addLiked(
    ctx: Context<RouterState & AuthState>,
    @body.json(zod(TLiked), { maxLength: 100_000 }) story: TLiked,
  ) {
    const { id } = ctx.state.requireUser();
    ctx.response.body = { stories: await this.liked.add(id!, story) };
  }

  @http.DELETE("/_/ai/liked/{storyId:[a-z0-9-]+}")
  async removeLiked(
    ctx: Context<RouterState & AuthState>,
    @pathParam("storyId") storyId: string,
  ) {
    const { id } = ctx.state.requireUser();
    ctx.response.body = { stories: await this.liked.remove(id!, storyId) };
  }

  @http.POST("/_/ai/story")
  async postStory(
    ctx: Context<RouterState & AuthState>,
    @body.json(zod(TStory), { maxLength: 65536 }) value: TStory,
  ) {
    const { id } = ctx.state.requireUser();
    const { server, model, effort } = value;
    const key = (await this.keys.get(id!))[server];
    if (key == null) {
      throw new ApplicationError(
        `No API key for ${AiServer.ALL.get(server)}, add it in the settings`,
      );
    }
    const text = await writeStory(
      value,
      makeChat({ server, model, effort, key }),
      await loadWordList(Language.ALL.get(value.language)),
    );
    ctx.response.body = { text };
  }
}
