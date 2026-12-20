import { type Context } from "@fastr/core";
import { ApplicationError } from "@fastr/errors";

/** Limits how often an address can do something. */
export class Limiter {
  readonly #counts = new Map<string, number>();
  #windowStart = 0;

  constructor(
    readonly limit: number,
    readonly windowMs: number = 10 * 60 * 1000,
  ) {}

  check(ctx: Context): void {
    // The socket address, not a proxy header, which the client can forge.
    const address = ctx.request.req.socket.remoteAddress ?? "";
    const now = Date.now();
    if (now - this.#windowStart > this.windowMs) {
      this.#windowStart = now;
      this.#counts.clear();
    }
    const count = (this.#counts.get(address) ?? 0) + 1;
    this.#counts.set(address, count);
    if (count > this.limit) {
      throw new ApplicationError("Too many attempts, try again in 10 minutes");
    }
  }
}
