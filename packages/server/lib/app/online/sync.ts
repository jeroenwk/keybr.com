import { injectable } from "@fastr/invert";
import { Logger } from "@keybr/logger";
import { PublicId } from "@keybr/publicid";
import { type Result } from "@keybr/result";
import { formatMessage } from "@keybr/result-io";
import { UserDataFactory } from "@keybr/result-userdata";
import { KeyResetsDatabase } from "../sync/keyresets.ts";
import { mergeOnlineData, resultKey, uploadBatches } from "../sync/merge.ts";
import { downloadLessons, uploadLessons } from "./client.ts";

export type OnlineSyncReport = {
  /** Lessons added from keybr.com. */
  readonly downloaded: number;
  /** Lessons sent to keybr.com. */
  readonly uploaded: number;
};

const refreshInterval = 5 * 60 * 1000;

/**
 * Keeps the lessons of the signed in users the same as on keybr.com.
 * Work for the same user runs one at a time, in order, so that no lesson is
 * uploaded twice.
 */
@injectable({ singleton: true })
export class OnlineSync {
  readonly #queues = new Map<number, Promise<unknown>>();
  readonly #uploaded = new Map<number, Set<string>>();
  readonly #refreshed = new Map<number, number>();

  constructor(
    readonly userData: UserDataFactory,
    readonly keyResets: KeyResetsDatabase,
  ) {}

  /** Full two-way sync. */
  sync(userId: number, cookie: string): Promise<OnlineSyncReport> {
    return this.#enqueue(userId, async () => {
      this.#refreshed.set(userId, Date.now());
      const { imported, missingOnline } = await mergeOnlineData(
        this.userData.load(new PublicId(userId)),
        await downloadLessons(cookie),
        await this.keyResets.get(userId),
      );
      const uploaded = await this.#upload(userId, cookie, missingOnline);
      return { downloaded: imported, uploaded };
    });
  }

  /**
   * Full sync if the last one was a while ago. Never fails and does not take
   * long: the local data can be used without keybr.com.
   */
  async refresh(userId: number, cookie: string): Promise<void> {
    if (Date.now() - (this.#refreshed.get(userId) ?? 0) < refreshInterval) {
      return;
    }
    let timer;
    await Promise.race([
      this.sync(userId, cookie).catch(logError),
      new Promise((resolve) => {
        timer = setTimeout(resolve, 8000);
      }),
    ]);
    clearTimeout(timer);
  }

  /** Sends new lessons in the background. The next full sync retries. */
  push(userId: number, cookie: string, results: readonly Result[]): void {
    this.#enqueue(userId, () => this.#upload(userId, cookie, results)).catch(
      (err) => {
        this.#refreshed.delete(userId);
        logError(err);
      },
    );
  }

  /** Waits until all background work of the user is done. */
  async flush(userId: number): Promise<void> {
    await this.#queues.get(userId);
  }

  async #upload(
    userId: number,
    cookie: string,
    results: readonly Result[],
  ): Promise<number> {
    let uploaded = this.#uploaded.get(userId);
    if (uploaded == null) {
      this.#uploaded.set(userId, (uploaded = new Set()));
    }
    const keys = uploaded;
    const missing = results.filter((result) => !keys.has(resultKey(result)));
    for (const batch of uploadBatches(missing)) {
      await uploadLessons(cookie, formatMessage(batch));
      for (const result of batch) {
        keys.add(resultKey(result));
      }
    }
    return missing.length;
  }

  #enqueue<T>(userId: number, task: () => Promise<T>): Promise<T> {
    const promise = (this.#queues.get(userId) ?? Promise.resolve()).then(task);
    const settled = promise.then(
      () => {},
      () => {},
    );
    this.#queues.set(userId, settled);
    settled
      .then(() => {
        if (this.#queues.get(userId) === settled) {
          this.#queues.delete(userId);
        }
      })
      .catch(() => {});
    return promise;
  }
}

function logError(err: any): void {
  Logger.warn("Cannot sync with keybr.com: %s", err?.message ?? err);
}
