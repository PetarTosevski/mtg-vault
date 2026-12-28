import { catalogFileOf, fixturePrintings } from "@mtg/core/fakes";
import type { PriceColumns } from "@mtg/protocol";
import { ConvexError } from "convex/values";
import { afterEach, describe, expect, it } from "vitest";
import { api, internal } from "../convex/_generated/api";
import { RECORD_BATCH, recordPrices } from "../convex/lib/priceRecord";
import type { PriceRecordDeps } from "../convex/lib/priceRecord";
import { makeTest, signedInAs } from "./setup";
import type { TestBackend } from "./setup";

const [sol, boltAlpha, counterspell, boltM10] = fixturePrintings;
if (!sol || !boltAlpha || !counterspell || !boltM10) throw new Error("fixture printings changed");

const id = (n: number, group = 8) =>
  `00000000-0000-4000-${group}000-${String(n).padStart(12, "0")}`;
const envelope = (n: number) => ({ schemaVersion: 1, id: id(n), at: "2026-12-04T12:00:00.000Z" });
const added = (n: number, printingId: string) => ({
  ...envelope(n),
  type: "copy.added",
  copyId: id(n, 9),
  printingId,
  attributes: { finish: "nonfoil", condition: "NM", language: "en" },
  to: { kind: "unfiled" },
});
const wished = (n: number, oracleId: string, target: unknown) => ({
  ...envelope(n),
  type: "wish.added",
  wishId: id(n, 9),
  wish: { oracleId, target, count: 1, priority: "normal", minCondition: null, decks: [] },
});

/** The fixture card list as of a day, every price raised by `plus` cents. */
function listOn(day: string, plus = 0) {
  const file = catalogFileOf(fixturePrintings);
  const cards = file.cards.map((card) => {
    const printings = card[3].map((printing) => {
      const raised = printing[5].map((cents) => (cents === null ? null : cents + plus));
      return [...printing.slice(0, 5), raised as PriceColumns] as typeof printing;
    });
    return [card[0], card[1], card[2], printings, card[4], card[5]] as typeof card;
  });
  return { pricesAt: `${day}T10:07:00.000+00:00`, cards };
}

/** The record's reads and writes against the in-process backend, two rows to a page. */
const deps = (t: TestBackend): PriceRecordDeps => {
  const opts = (cursor: string | null) => ({ paginationOpts: { numItems: 2, cursor } });
  return {
    ownedPage: (cursor) => t.query(internal.prices.ownedPage, opts(cursor)),
    wishedPage: (cursor) => t.query(internal.prices.wishedPage, opts(cursor)),
    record: (day, rows) => t.mutation(internal.prices.record, { day, rows }),
  };
};

const code = (error: unknown) =>
  error instanceof ConvexError ? (error.data as { code: string }).code : error;

describe("recording prices (tracer PH1)", () => {
  it("records a day for a printing someone owns, and none for one nobody has", async () => {
    const t = makeTest();
    const { as } = await signedInAs(t);
    await as.mutation(api.events.push, { events: [added(1, sol.id), added(2, sol.id)] });

    expect(await recordPrices(deps(t), listOn("2026-12-01"))).toBe(1);
    expect(await as.query(api.prices.history, { printingId: sol.id })).toEqual([
      { day: "2026-12-01", prices: [150, 420, null, 199, null, null] },
    ]);
    expect(await as.query(api.prices.history, { printingId: boltAlpha.id })).toEqual([]);
  });

  it("adds a day only when a price is another one, and never rewrites an older day", async () => {
    const t = makeTest();
    const { as } = await signedInAs(t);
    await as.mutation(api.events.push, { events: [added(1, sol.id)] });

    await recordPrices(deps(t), listOn("2026-12-01"));
    expect(await recordPrices(deps(t), listOn("2026-12-02"))).toBe(0);
    expect(await recordPrices(deps(t), listOn("2026-12-03", 25))).toBe(1);
    // The same day again, with Scryfall's later prices: the day's row is corrected.
    expect(await recordPrices(deps(t), listOn("2026-12-03", 30))).toBe(1);
    expect(await recordPrices(deps(t), listOn("2026-12-03", 30))).toBe(0);
    // A run for an earlier day changes nothing.
    expect(await recordPrices(deps(t), listOn("2026-12-02", 99))).toBe(0);

    expect(await as.query(api.prices.history, { printingId: sol.id })).toEqual([
      { day: "2026-12-01", prices: [150, 420, null, 199, null, null] },
      { day: "2026-12-03", prices: [180, 450, null, 229, null, null] },
    ]);
  });

  it("stops recording a card once it has left every collection", async () => {
    const t = makeTest();
    const { as } = await signedInAs(t);
    await as.mutation(api.events.push, { events: [added(1, sol.id)] });
    await recordPrices(deps(t), listOn("2026-12-01"));
    await as.mutation(api.events.push, {
      events: [
        {
          ...envelope(2),
          type: "copy.removed",
          copyId: id(1, 9),
          from: { kind: "unfiled" },
          removal: { kind: "lost-or-damaged" },
        },
      ],
    });
    expect(await recordPrices(deps(t), listOn("2026-12-02", 40))).toBe(0);
  });

  it("records a wished printing, and every printing of a card wished for by rule", async () => {
    const t = makeTest();
    const { as } = await signedInAs(t);
    const other = await signedInAs(t);
    await as.mutation(api.events.push, {
      events: [wished(1, sol.oracleId, { kind: "printing", printingId: sol.id })],
    });
    await other.as.mutation(api.events.push, {
      events: [wished(2, boltAlpha.oracleId, { kind: "rule", rule: "cheapest" })],
    });

    expect(await recordPrices(deps(t), listOn("2026-12-01"))).toBe(3);
    for (const printing of [sol, boltAlpha, boltM10]) {
      expect(await as.query(api.prices.history, { printingId: printing.id })).toHaveLength(1);
    }

    await as.mutation(api.events.push, {
      events: [{ ...envelope(3), type: "wish.removed", wishId: id(1, 9) }],
    });
    expect(await recordPrices(deps(t), listOn("2026-12-02", 10))).toBe(2);
  });

  it("reads what is tracked page by page and writes in batches", async () => {
    const pages = [
      { printings: [sol.id], cards: [], cursor: "a", done: false },
      { printings: [counterspell.id], cards: [], cursor: "b", done: true },
    ];
    const asked: (string | null)[] = [];
    const batches: number[] = [];
    const stored = await recordPrices(
      {
        ownedPage: (cursor) => {
          asked.push(cursor);
          return Promise.resolve(pages[asked.length - 1]!);
        },
        wishedPage: () => Promise.resolve({ printings: [], cards: [], cursor: "", done: true }),
        record: (_day, rows) => {
          batches.push(rows.length);
          return Promise.resolve(rows.length);
        },
      },
      listOn("2026-12-01"),
    );
    expect(asked).toEqual([null, "a"]);
    expect(batches).toEqual([2]);
    expect(stored).toBe(2);
    expect(RECORD_BATCH).toBeGreaterThan(1);
  });
});

describe("prices.history", () => {
  it("refuses a signed-out caller, and has nothing for an id that is no printing", async () => {
    const t = makeTest();
    await expect(t.query(api.prices.history, { printingId: sol.id })).rejects.toSatisfy(
      (e) => code(e) === "NOT_SIGNED_IN",
    );
    const { as } = await signedInAs(t);
    expect(await as.query(api.prices.history, { printingId: "sol ring" })).toEqual([]);
  });
});

describe("GET /test/prices", () => {
  const saved = { ...process.env };
  afterEach(() => {
    for (const name of ["CONVEX_CLOUD_URL", "TEST_SIGN_IN_SECRET"]) {
      if (saved[name] === undefined) delete process.env[name];
      else process.env[name] = saved[name];
    }
  });

  it("records the fixture prices on a local test backend only", async () => {
    const t = makeTest();
    const { as } = await signedInAs(t);
    await as.mutation(api.events.push, { events: [added(1, sol.id)] });

    process.env.TEST_SIGN_IN_SECRET = "s3cret";
    process.env.CONVEX_CLOUD_URL = "https://happy-otter-123.convex.cloud";
    expect((await t.fetch("/test/prices?secret=s3cret&day=2026-12-01")).status).toBe(404);

    process.env.CONVEX_CLOUD_URL = "http://127.0.0.1:3210";
    expect((await t.fetch("/test/prices?secret=wrong&day=2026-12-01")).status).toBe(404);
    expect((await t.fetch("/test/prices?secret=s3cret")).status).toBe(404);
    expect((await t.fetch("/test/prices?secret=s3cret&day=2026-12-01&plus=x")).status).toBe(404);
    const res = await t.fetch("/test/prices?secret=s3cret&day=2026-12-02&plus=25");
    expect(await res.json()).toEqual({ stored: 1 });
    expect(
      await t.query(internal.prices.ownedPage, {
        paginationOpts: { numItems: 10, cursor: null },
      }),
    ).toMatchObject({ printings: [sol.id], done: true });
    expect(await as.query(api.prices.history, { printingId: sol.id })).toEqual([
      { day: "2026-12-02", prices: [175, 445, null, 224, null, null] },
    ]);
  });
});
