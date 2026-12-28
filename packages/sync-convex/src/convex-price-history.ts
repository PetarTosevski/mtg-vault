import { VaultError } from "@mtg/core";
import type { PriceHistory } from "@mtg/core";
import { api } from "@mtg/backend/api";
import { PriceDay } from "@mtg/protocol";
import type { PrintingId } from "@mtg/protocol";
import { z } from "zod";

/** The one backend call made here; the app passes its Convex client. */
export interface PriceHistoryCaller {
  query(fn: typeof api.prices.history, args: { printingId: string }): Promise<unknown>;
}

/** How long the server may take: a device that is offline never gets an answer by itself. */
const PRICE_HISTORY_TIMEOUT_MS = 10_000;

const Days = z.array(PriceDay);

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
    let deadline: ReturnType<typeof setTimeout> | undefined;
    const late = new Promise<never>((_, reject) => {
      deadline = setTimeout(
        () => reject(new Error("the server did not answer in time")),
        this.#timeoutMs,
      );
    });
    try {
      const answer = await Promise.race([
        this.#convex.query(api.prices.history, { printingId: id }),
        late,
      ]);
      return Days.parse(answer).sort((a, b) => a.day.localeCompare(b.day));
    } catch (error) {
      console.warn("The price history could not be read.", error);
      throw new VaultError("PRICE_HISTORY_NOT_REACHED");
    } finally {
      clearTimeout(deadline);
    }
  }
}
