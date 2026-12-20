import { ApplicationError } from "@fastr/errors";
import { Logger } from "@keybr/logger";

export type Message = {
  readonly role: "system" | "user" | "assistant";
  readonly content: string;
};

export type Chat = (messages: readonly Message[]) => Promise<string>;

const urls: { readonly [server: string]: string } = {
  "zai-coding": "https://api.z.ai/api/coding/paas/v4",
  "zai-api": "https://api.z.ai/api/paas/v4",
};

/** Talks to a model of Z.AI, see https://docs.z.ai/api-reference */
export function makeChat({
  server,
  model,
  effort,
  key,
  signal = AbortSignal.timeout(4 * 60 * 1000),
}: {
  readonly server: string;
  readonly model: string;
  readonly effort: string;
  readonly key: string;
  readonly signal?: AbortSignal;
}): Chat {
  // Overridable for tests only.
  const url = process.env.KEYBR_AI_URL || urls[server];
  return async (messages) => {
    let status, body;
    try {
      const response = await fetch(`${url}/chat/completions`, {
        method: "POST",
        headers: {
          "Authorization": `Bearer ${key}`,
          "Content-Type": "application/json",
          "User-Agent": "keybr",
        },
        body: JSON.stringify({
          model,
          messages,
          thinking: { type: "enabled" },
          reasoning_effort: effort,
          stream: false,
        }),
        signal,
      });
      status = response.status;
      body = (await response.json().catch(() => null)) as any;
    } catch (err: any) {
      Logger.warn("Cannot reach Z.AI: %s", err.message);
      throw new ApplicationError(
        err.name === "TimeoutError"
          ? "Z.AI took too long to answer, try a lower effort"
          : "Z.AI cannot be reached, try again",
      );
    }
    const error = body?.error?.message ?? body?.msg;
    if (status === 401 || status === 403) {
      throw new ApplicationError(
        `Z.AI refused the API key${error ? `: ${error}` : ""}`,
      );
    }
    if (status !== 200 || error) {
      throw new ApplicationError(
        `Z.AI answered with an error: ${error ?? `HTTP ${status}`}`,
      );
    }
    const content = body?.choices?.[0]?.message?.content;
    if (typeof content !== "string" || content.trim() === "") {
      throw new ApplicationError("Z.AI answered without a story, try again");
    }
    return content;
  };
}
