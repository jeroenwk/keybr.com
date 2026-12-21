import { body, controller, http, pathParam } from "@fastr/controller";
import { Context } from "@fastr/core";
import { BadRequestError, NotFoundError } from "@fastr/errors";
import { injectable } from "@fastr/invert";
import { type RouterState } from "@fastr/middleware-router";
import { type SessionState } from "@fastr/middleware-session";
import { HighScoresFactory } from "@keybr/highscores";
import { type NamedUser } from "@keybr/pages-shared";
import { PublicId } from "@keybr/publicid";
import { type Result } from "@keybr/result";
import { formatMessage, parseMessage } from "@keybr/result-io";
import { UserDataFactory } from "@keybr/result-userdata";
import { z } from "zod";
import { type AuthState, pProfileOwner } from "../auth/index.ts";
import { zod } from "../auth/zod.ts";
import { requireDesktopApp } from "../desktop/mode.ts";
import { isServerMode } from "../online/mode.ts";
import { OnlineSync } from "../online/sync.ts";
import { KeyResetsDatabase } from "./keyresets.ts";
import { mergeOnlineData, uploadBatches } from "./merge.ts";

const TReset = z.object({
  family: z.string().regex(/^[a-z0-9-]{1,32}$/),
  codePoint: z.number().int().min(1).max(0x10ffff),
});
type TReset = z.infer<typeof TReset>;
const PReset = zod(TReset, () => {
  throw new BadRequestError("Invalid letter");
});

@injectable()
@controller()
export class Controller {
  constructor(
    readonly highScores: HighScoresFactory,
    readonly userData: UserDataFactory,
    readonly online: OnlineSync,
    readonly keyResets: KeyResetsDatabase,
  ) {}

  @http.GET("/_/sync/data/{id:[a-zA-Z0-9]+}")
  async getPublicData(
    ctx: Context<RouterState & AuthState>,
    @pathParam("id", pProfileOwner) profileOwner: NamedUser,
  ) {
    const { id } = profileOwner;
    await this.userData.load(PublicId.of(id)).serve(ctx);
  }

  @http.GET("/_/sync/data")
  async getData(ctx: Context<RouterState & SessionState & AuthState>) {
    const { id } = ctx.state.requireUser();
    const cookie = onlineCookie(ctx);
    if (cookie != null) {
      await this.online.refresh(id!, cookie);
    }
    await this.userData.load(new PublicId(id!)).serve(ctx);
  }

  @http.POST("/_/sync/data")
  async postData(
    ctx: Context<RouterState & SessionState & AuthState>,
    @body.binary(null, { maxLength: 1048576 }) value: Buffer,
  ) {
    const { id } = ctx.state.requireUser();
    const results = await parseResults(value);
    await this.userData.load(new PublicId(id!)).append(results);
    await this.highScores.append(id!, results);
    const cookie = onlineCookie(ctx);
    if (cookie != null) {
      this.online.push(id!, cookie, results);
    }
    ctx.response.status = 204;
  }

  /**
   * Desktop app only: two-way merge with the keybr.com online account.
   *
   * The request body is the online typing data, as downloaded from
   * `GET https://www.keybr.com/_/sync/data` (file format, may be empty).
   *
   * 1. Online lessons that are missing locally are added to the local account.
   * 2. Local lessons that are missing online are returned in `upload.batches`,
   *    ready to be sent to `POST https://www.keybr.com/_/sync/data` one batch
   *    per request (`data` is base64, in the format that endpoint expects).
   */
  @http.POST("/_/desktop/sync")
  async syncData(
    ctx: Context<RouterState & AuthState>,
    @body.binary(null, { maxLength: 512 * 1048576 }) value: Buffer,
  ) {
    requireDesktopApp(ctx);
    const { id } = ctx.state.requireUser();
    const userData = this.userData.load(new PublicId(id!));
    let merged;
    try {
      merged = await mergeOnlineData(userData, new Uint8Array(value));
    } catch (err: any) {
      throw new BadRequestError(err.message);
    }
    const { received, imported, missingOnline } = merged;
    const batches: { count: number; data: string }[] = [];
    for (const batch of uploadBatches(missingOnline)) {
      batches.push({
        count: batch.length,
        data: Buffer.from(formatMessage(batch)).toString("base64"),
      });
    }
    ctx.response.body = {
      received,
      imported,
      skipped: received - imported,
      upload: { count: missingOnline.length, batches },
    };
  }

  @http.DELETE("/_/sync/data")
  async deleteData(ctx: Context<RouterState & AuthState>) {
    const { id } = ctx.state.requireUser();
    await this.userData.load(new PublicId(id!)).delete();
    // Without lessons, there is nothing to reset.
    await this.keyResets.clear(id!);
    ctx.response.status = 204;
  }

  /** When the statistics of letters were reset, see `KeyResets`. */
  @http.GET("/_/sync/key-resets")
  async getKeyResets(ctx: Context<RouterState & AuthState>) {
    const { id } = ctx.state.requireUser();
    ctx.response.body = { resets: await this.keyResets.get(id!) };
    ctx.response.headers.set("Cache-Control", "private, no-cache");
  }

  /**
   * Resets the statistics of a letter of a keyboard layout family: lessons
   * typed before now no longer count for it.
   */
  @http.POST("/_/sync/key-resets")
  async postKeyReset(
    ctx: Context<RouterState & AuthState>,
    @body.json(PReset, { maxLength: 4096 })
    { family, codePoint }: TReset,
  ) {
    const { id } = ctx.state.requireUser();
    ctx.response.body = {
      resets: await this.keyResets.reset(id!, family, codePoint),
    };
  }
}

/** In server mode, the keybr.com session of the user. */
function onlineCookie(ctx: Context<SessionState>): string | null {
  return isServerMode() ? ctx.state.session.get("onlineCookie") : null;
}

// TODO Parse asynchronously in batches.
// TODO Convert to middleware.
async function parseResults(buffer: Buffer): Promise<Result[]> {
  const results = [];
  try {
    for (const result of parseMessage(buffer)) {
      if (result.validate()) {
        results.push(result);
      }
    }
  } catch (err: any) {
    throw new BadRequestError(err.message);
  }
  return results;
}
