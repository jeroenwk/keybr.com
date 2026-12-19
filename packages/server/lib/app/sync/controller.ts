import { body, controller, http, pathParam } from "@fastr/controller";
import { Context } from "@fastr/core";
import { BadRequestError, ForbiddenError, NotFoundError } from "@fastr/errors";
import { injectable } from "@fastr/invert";
import { type RouterState } from "@fastr/middleware-router";
import { HighScoresFactory } from "@keybr/highscores";
import { type NamedUser } from "@keybr/pages-shared";
import { PublicId } from "@keybr/publicid";
import { type Result } from "@keybr/result";
import { formatMessage, parseFile, parseMessage } from "@keybr/result-io";
import { UserDataFactory } from "@keybr/result-userdata";
import { type AuthState, pProfileOwner } from "../auth/index.ts";
import { isDesktop, isLocalRequest } from "../desktop.ts";

@injectable()
@controller()
export class Controller {
  constructor(
    readonly highScores: HighScoresFactory,
    readonly userData: UserDataFactory,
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
  async getData(ctx: Context<RouterState & AuthState>) {
    const { id } = ctx.state.requireUser();
    await this.userData.load(new PublicId(id!)).serve(ctx);
  }

  @http.POST("/_/sync/data")
  async postData(
    ctx: Context<RouterState & AuthState>,
    @body.binary(null, { maxLength: 1048576 }) value: Buffer,
  ) {
    const { id } = ctx.state.requireUser();
    const results = await parseResults(value);
    await this.userData.load(new PublicId(id!)).append(results);
    await this.highScores.append(id!, results);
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
   *
   * Lessons are never modified once recorded, so the merge is a set union.
   * It is idempotent: running it again after an interrupted upload only
   * returns the lessons that are still missing online.
   */
  @http.POST("/_/desktop/sync")
  async syncData(
    ctx: Context<RouterState & AuthState>,
    @body.binary(null, { maxLength: 512 * 1048576 }) value: Buffer,
  ) {
    if (!isDesktop()) {
      throw new NotFoundError();
    }
    if (!isLocalRequest(ctx)) {
      // Only the desktop app itself syncs, not other computers on the local
      // network when the app is shared.
      throw new ForbiddenError();
    }
    const { id } = ctx.state.requireUser();
    const userData = this.userData.load(new PublicId(id!));
    const local: Result[] = [];
    for await (const result of userData.read()) {
      local.push(result);
    }
    let online: Result[];
    try {
      online = value.length > 0 ? [...parseFile(new Uint8Array(value))] : [];
    } catch (err: any) {
      throw new BadRequestError(err.message);
    }
    // Online → local.
    const localKeys = new Set(local.map(resultKey));
    const added: Result[] = [];
    for (const result of online) {
      const key = resultKey(result);
      if (result.validate() && !localKeys.has(key)) {
        localKeys.add(key);
        added.push(result);
      }
    }
    added.sort((a, b) => a.timeStamp - b.timeStamp);
    await userData.append(added);
    // Local → online.
    const onlineKeys = new Set(online.map(resultKey));
    const missingOnline = local.filter(
      (result) => result.validate() && !onlineKeys.has(resultKey(result)),
    );
    const batches: { count: number; data: string }[] = [];
    for (let i = 0; i < missingOnline.length; i += uploadBatchSize) {
      const batch = missingOnline.slice(i, i + uploadBatchSize);
      batches.push({
        count: batch.length,
        data: Buffer.from(formatMessage(batch)).toString("base64"),
      });
    }
    ctx.response.body = {
      received: online.length,
      imported: added.length,
      skipped: online.length - added.length,
      upload: { count: missingOnline.length, batches },
    };
  }

  @http.DELETE("/_/sync/data")
  async deleteData(ctx: Context<RouterState & AuthState>) {
    const { id } = ctx.state.requireUser();
    await this.userData.load(new PublicId(id!)).delete();
    ctx.response.status = 204;
  }
}

// keybr.com accepts at most 1 MiB per upload; a lesson takes well under 1 KiB.
const uploadBatchSize = 500;

/** Identifies a lesson. Timestamps are stored with a precision of seconds. */
function resultKey(result: Result): string {
  return `${result.timeStamp}:${result.length}:${result.time}:${result.errors}`;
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
