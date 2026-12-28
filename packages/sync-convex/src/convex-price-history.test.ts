import { describePriceHistoryContract } from "@mtg/core/testing";
import { fixturePrintings } from "@mtg/core/fakes";
import { internal } from "@mtg/backend/api";
import { makeTest, signedInAs } from "@mtg/backend/testing";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { ConvexPriceHistory } from "./convex-price-history.ts";

const sol = fixturePrintings[0]!;

describePriceHistoryContract("ConvexPriceHistory", async (recorded) => {
  const t = makeTest();
  const { as } = await signedInAs(t);
  // The server records day after day, and leaves a day older than a printing's newest alone.
  const inOrder = [...recorded].sort((a, b) => a.day.localeCompare(b.day));
  for (const { printingId, day, prices } of inOrder) {
    await t.mutation(internal.prices.record, { day, rows: [{ printingId, prices }] });
  }
  return new ConvexPriceHistory(as);
});

describe("ConvexPriceHistory", () => {
  beforeEach(() => {
    vi.spyOn(console, "warn").mockImplementation(() => undefined);
  });
  afterEach(() => {
    vi.restoreAllMocks();
    vi.useRealTimers();
  });
  const notReached = expect.objectContaining({ code: "PRICE_HISTORY_NOT_REACHED" }) as Error;

  it("says the prices were not reached when the caller is signed out", async () => {
    await expect(new ConvexPriceHistory(makeTest()).daysOf(sol.id)).rejects.toEqual(notReached);
  });

  it("says so when the server answers in a shape it cannot read (rule 6)", async () => {
    const history = new ConvexPriceHistory({
      query: () => Promise.resolve([{ day: "yesterday", prices: [1] }]),
    });
    await expect(history.daysOf(sol.id)).rejects.toEqual(notReached);
  });

  it("gives up when the server does not answer in time", async () => {
    vi.useFakeTimers();
    const history = new ConvexPriceHistory({ query: () => new Promise(() => undefined) }, 500);
    const asked = history.daysOf(sol.id);
    const refused = expect(asked).rejects.toEqual(notReached);
    await vi.advanceTimersByTimeAsync(500);
    await refused;
  });
});
