import { applyKeyResets, type KeyResets, type Result } from "@keybr/result";
import { parseFile } from "@keybr/result-io";
import { type UserData } from "@keybr/result-userdata";

// keybr.com accepts at most 1 MiB per upload; a lesson takes well under 1 KiB.
export const uploadBatchSize = 500;

/** Identifies a lesson. Timestamps are stored with a precision of seconds. */
export function resultKey(result: Result): string {
  return `${result.timeStamp}:${result.length}:${result.time}:${result.errors}`;
}

/**
 * Two-way merge with the typing data of a keybr.com account.
 *
 * 1. Online lessons that are missing locally are added to the local data.
 * 2. Local lessons that are missing online are returned, to be uploaded.
 *
 * Lessons are never modified once recorded, so the merge is a set union.
 * It is idempotent: running it again after an interrupted upload only
 * returns the lessons that are still missing online.
 *
 * The one exception is the removal of the statistics of a letter: an online
 * lesson typed before it gets the data of the letter emptied when it arrives
 * here, as the local lessons have (`resets`, see `KeyResets`).
 *
 * @param userData The local data.
 * @param data The online data, in the file format, may be empty.
 * @param resets When the statistics of letters were removed.
 */
export async function mergeOnlineData(
  userData: UserData,
  data: Uint8Array,
  resets: KeyResets = {},
): Promise<{
  readonly received: number;
  readonly imported: number;
  readonly missingOnline: readonly Result[];
}> {
  const online = data.length > 0 ? [...parseFile(data)] : [];
  const local: Result[] = [];
  for await (const result of userData.read()) {
    local.push(result);
  }
  // Online → local.
  const localKeys = new Set(local.map(resultKey));
  const added: Result[] = [];
  for (const result of online) {
    const key = resultKey(result);
    if (result.validate() && !localKeys.has(key)) {
      localKeys.add(key);
      added.push(applyKeyResets(result, resets));
    }
  }
  added.sort((a, b) => a.timeStamp - b.timeStamp);
  await userData.append(added);
  // Local → online.
  const onlineKeys = new Set(online.map(resultKey));
  const missingOnline = local.filter(
    (result) => result.validate() && !onlineKeys.has(resultKey(result)),
  );
  return { received: online.length, imported: added.length, missingOnline };
}

export function* uploadBatches(
  results: readonly Result[],
): Iterable<readonly Result[]> {
  for (let i = 0; i < results.length; i += uploadBatchSize) {
    yield results.slice(i, i + uploadBatchSize);
  }
}
