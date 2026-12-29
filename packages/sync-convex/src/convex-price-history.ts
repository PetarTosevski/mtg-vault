import { VaultError } from "@mtg/core";
import type { PriceHistory } from "@mtg/core";
import { api } from "@mtg/backend/api";
import { PriceDay, ValueDay } from "@mtg/protocol";
import type { PrintingId } from "@mtg/protocol";
import { z } from "zod";

/** The one backend call made here; the app passes its Convex client. */
export interface PriceHistoryCaller {
  query(fn: typeof api.prices.history, args: { printingId: string }): Promise<unknown>;
  query(fn: typeof api.prices.valueHistory, args: Record<string, never>): Promise<unknown>;
}

/** How long the server may take: a device that is offline never gets an answer by itself. */
const PRICE_HISTORY_TIMEOUT_MS = 10_000;

const Days = z.array(PriceDay);
const Values = z.array(ValueDay);

/**
 * A printing's recorded prices, read from the backend
 * (`packages/backend/convex/prices.ts`) when asked: they are not kept on the
 * device. No answer in time, a refusal or an answer in another shape is
 * PRICE_HISTORY_NOT_REACHED.
 */
export class ConvexPriceHistory implements PriceHistory {
  readonly #convex: PriceHistoryCaller;
  readonly #timeoutMs: number;

  constructor(convex: PriceHistoryCaller, timeoutMs: number = PRICE_HISTORY_TIMEOUT_MS) {
    this.#convex = convex;
    this.#timeoutMs = timeoutMs;
  }

  async daysOf(id: PrintingId): Promise<PriceDay[]> {
    const answer = await this.#ask(() =>
      this.#convex.query(api.prices.history, { printingId: id }),
    );
    return this.#read(() => Days.parse(answer).sort((a, b) => a.day.localeCompare(b.day)));
  }

  async valueDays(): Promise<ValueDay[]> {
    const answer = await this.#ask(() => this.#convex.query(api.prices.valueHistory, {}));
    return this.#read(() => Values.parse(answer).sort((a, b) => a.day.localeCompare(b.day)));
  }

  /** An answer in another shape is as good as none (rule 6). */
  #read<T>(parse: () => T): T {
    try {
      return parse();
    } catch (error) {
      console.warn("The price history could not be read.", error);
      throw new VaultError("PRICE_HISTORY_NOT_REACHED");
    }
  }

  async #ask(call: () => Promise<unknown>): Promise<unknown> {
    let deadline: ReturnType<typeof setTimeout> | undefined;
    const late = new Promise<never>((_, reject) => {
      deadline = setTimeout(
        () => reject(new Error("the server did not answer in time")),
        this.#timeoutMs,
      );
    });
    try {
      return await Promise.race([call(), late]);
    } catch (error) {
      console.warn("The price history could not be read.", error);
      throw new VaultError("PRICE_HISTORY_NOT_REACHED");
    } finally {
      clearTimeout(deadline);
    }
  }
}
