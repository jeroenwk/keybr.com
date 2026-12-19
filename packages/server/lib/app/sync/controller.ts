import { body, controller, http, pathParam } from "@fastr/controller";
import { Context } from "@fastr/core";
import { BadRequestError, NotFoundError } from "@fastr/errors";
import { injectable } from "@fastr/invert";
import { type RouterState } from "@fastr/middleware-router";
import { HighScoresFactory } from "@keybr/highscores";
import { type NamedUser } from "@keybr/pages-shared";
import { PublicId } from "@keybr/publicid";
import { type Result } from "@keybr/result";
import { parseFile, parseMessage } from "@keybr/result-io";
import { UserDataFactory } from "@keybr/result-userdata";
import { type AuthState, pProfileOwner } from "../auth/index.ts";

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
   * Desktop app only: merges typing data downloaded from keybr.com
   * (in the file format of `GET /_/sync/data`) into the local account.
   * Results that already exist locally are skipped.
   */
  @http.POST("/_/desktop/import")
  async importData(
    ctx: Context<RouterState & AuthState>,
    @body.binary(null, { maxLength: 512 * 1048576 }) value: Buffer,
  ) {
    if (process.env.KEYBR_DESKTOP !== "1") {
      throw new NotFoundError();
    }
    const { id } = ctx.state.requireUser();
    const userData = this.userData.load(new PublicId(id!));
    const seen = new Set<string>();
    for await (const result of userData.read()) {
      seen.add(resultKey(result));
    }
    let incoming: Result[];
    try {
      incoming = [...parseFile(new Uint8Array(value))];
    } catch (err: any) {
      throw new BadRequestError(err.message);
    }
    const added: Result[] = [];
    for (const result of incoming) {
      const key = resultKey(result);
      if (result.validate() && !seen.has(key)) {
        seen.add(key);
        added.push(result);
      }
    }
    added.sort((a, b) => a.timeStamp - b.timeStamp);
    await userData.append(added);
    ctx.response.body = {
      received: incoming.length,
      imported: added.length,
      skipped: incoming.length - added.length,
    };
  }

  @http.DELETE("/_/sync/data")
  async deleteData(ctx: Context<RouterState & AuthState>) {
    const { id } = ctx.state.requireUser();
    await this.userData.load(new PublicId(id!)).delete();
    ctx.response.status = 204;
  }
}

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
