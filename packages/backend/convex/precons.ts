/**
 * The preconstructed products devices can pick from (decision mtg-i1y.116):
 * decks, packs and drops whose exact cards are known. The list is MTGJSON's
 * (mtgjson.com), read once a day (`crons.ts`) and kept as one row; a product's
 * cards are asked for when it is picked (`deckLinks.mtgjson`).
 */
import { MtgjsonDeckList, PRECON_LIST_VERSION, PreconId } from "@mtg/protocol";
import type { PreconList } from "@mtg/protocol";
import { v } from "convex/values";
import { internal } from "./_generated/api";
import { env, internalAction, internalMutation, internalQuery } from "./_generated/server";
import type { ActionCtx } from "./_generated/server";
import { backendError } from "./lib/errors";
import { userAction } from "./lib/functions";
import { testMode } from "./lib/testMode";

const LIST_URL = "https://mtgjson.com/api/v5/DeckList.json";
const TIMEOUT_MS = 20_000;
/** MTGJSON asks clients to name themselves, as Scryfall does. */
const HEADERS = {
  "User-Agent": "MTGVault/0.1 (+https://vault.dualityheart.com)",
  Accept: "application/json",
};

export const stored = internalQuery({
  args: {},
  returns: v.union(v.string(), v.null()),
  handler: async (ctx) => {
    const row = await ctx.db.query("precons").first();
    return row?.schemaVersion === PRECON_LIST_VERSION ? row.body : null;
  },
});

export const store = internalMutation({
  args: { body: v.string() },
  returns: v.null(),
  handler: async (ctx, { body }) => {
    for (const row of await ctx.db.query("precons").collect()) await ctx.db.delete(row._id);
    await ctx.db.insert("precons", { schemaVersion: PRECON_LIST_VERSION, body });
    return null;
  },
});

/** Reads MTGJSON's list and stores it; a product whose file name is no id is left out. */
async function refreshFromMtgjson(ctx: ActionCtx): Promise<string> {
  const res = await fetch(LIST_URL, { headers: HEADERS, signal: AbortSignal.timeout(TIMEOUT_MS) });
  if (!res.ok) throw new Error(`MTGJSON answered ${res.status} for its list of decks.`);
  const { data } = MtgjsonDeckList.parse(await res.json());
  const list: PreconList = {
    schemaVersion: PRECON_LIST_VERSION,
    precons: data.flatMap(({ fileName, name, type, code, releaseDate }) =>
      PreconId.safeParse(fileName).success && name !== "" && type !== ""
        ? [[fileName, name, type, code, releaseDate ?? ""] satisfies PreconList["precons"][number]]
        : [],
    ),
  };
  const body = JSON.stringify(list);
  await ctx.runMutation(internal.precons.store, { body });
  return body;
}

export const refresh = internalAction({
  args: {},
  returns: v.null(),
  handler: async (ctx) => {
    await refreshFromMtgjson(ctx);
    return null;
  },
});

/** The daily run (`crons.ts`); skipped on the local test backend, which asks no outside site. */
export const daily = internalAction({
  args: {},
  returns: v.null(),
  handler: async (ctx) => {
    if (!testMode(env)) await refreshFromMtgjson(ctx);
    return null;
  },
});

/**
 * The list, as JSON (a PreconList). Before the first daily run there is none
 * stored, and it is read from MTGJSON there and then.
 */
export const current = userAction({
  args: {},
  returns: v.string(),
  handler: async (ctx): Promise<string> => {
    const body = await ctx.runQuery(internal.precons.stored, {});
    if (body !== null) return body;
    try {
      return await refreshFromMtgjson(ctx);
    } catch (error) {
      console.warn("MTGJSON's list of decks could not be read.", error);
      throw backendError("DECK_SITE_NOT_ANSWERING");
    }
  },
});
