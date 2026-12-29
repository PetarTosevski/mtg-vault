/**
 * Prices over time (tracer PH1, decision mtg-i1y.101): the daily card list run
 * records them through `lib/priceRecord.ts`, and a signed-in device reads one
 * printing's days. See the `priceDays` table.
 */
import { catalogFileOf, fixturePrintings } from "@mtg/core/fakes";
import { PriceColumns, PrintingId, StoredCopy, StoredPlace } from "@mtg/protocol";
import { paginationOptsValidator } from "convex/server";
import { v } from "convex/values";
import { env, httpAction, internalMutation, internalQuery } from "./_generated/server";
import { userQuery } from "./lib/functions";
import { priceRecordDeps, recordPrices } from "./lib/priceRecord";
import type { TrackedPage } from "./lib/priceRecord";
import { testSecretMatches } from "./lib/testMode";

const PRICE_DAY_VERSION = 1;
const VALUE_DAY_VERSION = 1;

const finish = v.union(v.literal("nonfoil"), v.literal("foil"), v.literal("etched"));
const trackedPage = v.object({
  printings: v.array(v.string()),
  cards: v.array(v.string()),
  owned: v.array(v.object({ ownerId: v.string(), printingId: v.string(), finish })),
  cursor: v.string(),
  done: v.boolean(),
});
const prices = v.array(v.union(v.number(), v.null()));
const marketWorth = v.object({ amount: v.number(), unpriced: v.number() });

/** The printings of a page of copies, of every account, that are still in a collection. */
export const ownedPage = internalQuery({
  args: { paginationOpts: paginationOptsValidator },
  returns: trackedPage,
  handler: async (ctx, { paginationOpts }): Promise<TrackedPage> => {
    const { page, continueCursor, isDone } = await ctx.db.query("copies").paginate(paginationOpts);
    const owned = page.flatMap((row) => {
      const copy = StoredCopy.parse(JSON.parse(row.body));
      const { printingId, attributes } = copy;
      return copy.gone ? [] : [{ ownerId: row.ownerId, printingId, finish: attributes.finish }];
    });
    const printings = [...new Set(owned.map((copy) => copy.printingId))];
    return { printings, cards: [], owned, cursor: continueCursor, done: isDone };
  },
});

/** What a page of places, of every account, wishes for: a printing, or a card by rule. */
export const wishedPage = internalQuery({
  args: { paginationOpts: paginationOptsValidator },
  returns: trackedPage,
  handler: async (ctx, { paginationOpts }): Promise<TrackedPage> => {
    const { page, continueCursor, isDone } = await ctx.db.query("places").paginate(paginationOpts);
    const printings = new Set<string>();
    const cards = new Set<string>();
    for (const row of page) {
      const place = StoredPlace.parse(JSON.parse(row.body));
      if (place.kind !== "wish" || place.removed) continue;
      if (place.target.kind === "printing") printings.add(place.target.printingId);
      else cards.add(place.oracleId);
    }
    return {
      printings: [...printings],
      cards: [...cards],
      owned: [],
      cursor: continueCursor,
      done: isDone,
    };
  },
});

const same = (a: readonly (number | null)[], b: readonly (number | null)[]) =>
  a.length === b.length && a.every((amount, i) => amount === b[i]);

/**
 * Stores a day's prices for the printings whose prices are not what their
 * newest row says. Running a day twice changes nothing, and a day older than
 * the newest row is left alone. Returns how many rows were written.
 */
export const record = internalMutation({
  args: { day: v.string(), rows: v.array(v.object({ printingId: v.string(), prices })) },
  returns: v.number(),
  handler: async (ctx, { day, rows }) => {
    let written = 0;
    for (const row of rows) {
      const newest = await ctx.db
        .query("priceDays")
        .withIndex("by_printing_day", (q) => q.eq("printingId", row.printingId))
        .order("desc")
        .first();
      if (newest && (newest.day > day || same(newest.prices, row.prices))) continue;
      if (newest?.day === day) await ctx.db.patch(newest._id, { prices: row.prices });
      else await ctx.db.insert("priceDays", { schemaVersion: PRICE_DAY_VERSION, day, ...row });
      written += 1;
    }
    return written;
  },
});

/** Stores what each account's collection is worth on a day; a day already there is replaced. */
export const recordValues = internalMutation({
  args: {
    day: v.string(),
    rows: v.array(
      v.object({ ownerId: v.string(), cardmarket: marketWorth, tcgplayer: marketWorth }),
    ),
  },
  returns: v.null(),
  handler: async (ctx, { day, rows }) => {
    for (const row of rows) {
      const ownerId = ctx.db.normalizeId("users", row.ownerId);
      if (!ownerId) continue;
      const { cardmarket, tcgplayer } = row;
      const there = await ctx.db
        .query("valueDays")
        .withIndex("by_owner_day", (q) => q.eq("ownerId", ownerId).eq("day", day))
        .unique();
      if (there) await ctx.db.patch(there._id, { cardmarket, tcgplayer });
      else
        await ctx.db.insert("valueDays", {
          schemaVersion: VALUE_DAY_VERSION,
          ownerId,
          day,
          cardmarket,
          tcgplayer,
        });
    }
    return null;
  },
});

/** What the signed-in account's collection was worth on each recorded day, oldest first. */
export const valueHistory = userQuery({
  args: {},
  returns: v.array(v.object({ day: v.string(), cardmarket: marketWorth, tcgplayer: marketWorth })),
  handler: async (ctx) => {
    const rows = await ctx.db
      .query("valueDays")
      .withIndex("by_owner_day", (q) => q.eq("ownerId", ctx.userId))
      .collect();
    return rows.map(({ day, cardmarket, tcgplayer }) => ({ day, cardmarket, tcgplayer }));
  },
});

/** A printing's recorded days, oldest first; none for one that was never tracked. */
export const history = userQuery({
  args: { printingId: v.string() },
  returns: v.array(v.object({ day: v.string(), prices })),
  handler: async (ctx, args) => {
    const id = PrintingId.safeParse(args.printingId);
    if (!id.success) return [];
    const rows = await ctx.db
      .query("priceDays")
      .withIndex("by_printing_day", (q) => q.eq("printingId", id.data))
      .collect();
    return rows.map((row) => ({ day: row.day, prices: row.prices }));
  },
});

/**
 * Local test backend only (the gate is the secret; anywhere else a plain 404):
 * `GET /test/prices?secret=...&day=2026-12-01&plus=25` records the fixture
 * card list's prices as of that day, each raised by `plus` cents, so the
 * browser tests see a history without waiting for days to pass.
 */
export const recordFixtureRoute = httpAction(async (ctx, request) => {
  const url = new URL(request.url);
  const day = url.searchParams.get("day");
  const plus = Number(url.searchParams.get("plus") ?? 0);
  if (!testSecretMatches(env, url.searchParams.get("secret")) || !day || !Number.isInteger(plus)) {
    return new Response(null, { status: 404 });
  }
  const fixture = catalogFileOf(fixturePrintings);
  const cards = fixture.cards.map((card) => {
    const printings = card[3].map((printing) => {
      const raised = PriceColumns.parse(
        printing[5].map((cents) => (cents === null ? null : cents + plus)),
      );
      return [...printing.slice(0, 5), raised] as typeof printing;
    });
    return [card[0], card[1], card[2], printings, card[4], card[5]] as typeof card;
  });
  const stored = await recordPrices(priceRecordDeps(ctx), {
    pricesAt: `${day}T10:00:00.000+00:00`,
    cards,
  });
  return Response.json({ stored }, { headers: { "Cache-Control": "no-store" } });
});
