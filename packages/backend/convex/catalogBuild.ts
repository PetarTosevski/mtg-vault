"use node";
/**
 * Builds the card list from Scryfall (decision mtg-i1y.76). A Node action:
 * the bulk file is ~650 MB unzipped, read line by line, and the build needs
 * more memory than the default runtime has. It uses only web-standard APIs
 * (streams, compression, crypto.subtle), which Node also provides. Runs daily
 * (`crons.ts`); the logic lives in `lib/catalogRefresh.ts`.
 */
import { catalogFileOf, fixturePrintings } from "@mtg/core/fakes";
import type { CatalogFile } from "@mtg/protocol";
import { v } from "convex/values";
import { internal } from "./_generated/api";
import { env, internalAction } from "./_generated/server";
import type { ActionCtx } from "./_generated/server";
import { readTagged, refreshCatalog } from "./lib/catalogRefresh";
import type { Published } from "./lib/catalogRefresh";
import { priceRecordDeps, recordPrices } from "./lib/priceRecord";
import { testMode } from "./lib/testMode";

/** Scryfall asks API clients to name themselves (S3). */
const SCRYFALL_HEADERS = {
  "User-Agent": "MTGVault/0.1 (+https://vault.dualityheart.com)",
  Accept: "application/json",
};

const TAG_PAGE_PAUSE_MS = 100;

async function get(url: string): Promise<Response> {
  const res = await fetch(url, { headers: SCRYFALL_HEADERS });
  if (!res.ok) throw new Error(`Scryfall answered ${res.status} for ${url}.`);
  return res;
}

/** The lines of a gzipped text stream, as they arrive. */
async function* gunzippedLines(
  body: ReadableStream<Uint8Array<ArrayBuffer>>,
): AsyncIterable<string> {
  const reader = body
    .pipeThrough(new DecompressionStream("gzip"))
    .pipeThrough(new TextDecoderStream())
    .getReader();
  let rest = "";
  for (;;) {
    const { done, value } = await reader.read();
    if (done) break;
    const lines = (rest + value).split("\n");
    rest = lines.pop() ?? "";
    yield* lines;
  }
  if (rest !== "") yield rest;
}

async function gzip(text: string): Promise<Uint8Array<ArrayBuffer>> {
  const stream = new Blob([text]).stream().pipeThrough(new CompressionStream("gzip"));
  return new Uint8Array(await new Response(stream).arrayBuffer());
}

async function sha256(text: string): Promise<string> {
  const digest = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(text));
  return [...new Uint8Array(digest)].map((b) => b.toString(16).padStart(2, "0")).join("");
}

async function publish(
  ctx: ActionCtx,
  file: CatalogFile,
  scryfallUpdatedAt: string,
): Promise<void> {
  const gzipped = await gzip(JSON.stringify(file));
  const storageId = await ctx.storage.store(new Blob([gzipped], { type: "application/gzip" }));
  await ctx.runMutation(internal.catalog.record, {
    version: file.version,
    schemaVersion: file.schemaVersion,
    storageId,
    scryfallUpdatedAt,
    cards: file.cards.length,
    printings: file.cards.reduce((n, card) => n + card[3].length, 0),
    bytes: gzipped.length,
  });
}

export const refresh = internalAction({
  args: {},
  returns: v.string(),
  handler: (ctx): Promise<string> => refreshFromScryfall(ctx),
});

/**
 * The daily run (`crons.ts`). Skipped on the local test backend, whose e2e
 * tests rely on the fixture card list; `refresh` can still be run there by hand.
 */
export const daily = internalAction({
  args: {},
  returns: v.string(),
  handler: (ctx): Promise<string> =>
    testMode(env) ? Promise.resolve("skipped on the test backend") : refreshFromScryfall(ctx),
});

function refreshFromScryfall(ctx: ActionCtx): Promise<string> {
  return refreshCatalog({
    fetchIndex: async (): Promise<unknown> =>
      (await get("https://api.scryfall.com/bulk-data")).json(),
    async *lines(url: string): AsyncIterable<string> {
      const res = await get(url);
      if (res.body) yield* gunzippedLines(res.body);
    },
    tagged: () =>
      readTagged(async (url: string): Promise<unknown> => {
        // Scryfall asks for 50 to 100 ms between requests.
        await new Promise((resolve) => setTimeout(resolve, TAG_PAGE_PAUSE_MS));
        return (await get(url)).json();
      }),
    hash: async (text: string): Promise<string> => (await sha256(text)).slice(0, 16),
    latest: async (): Promise<Published | null> => ctx.runQuery(internal.catalog.latest, {}),
    publish: (file: CatalogFile, updatedAt: string): Promise<void> => publish(ctx, file, updatedAt),
    markChecked: async (scryfallUpdatedAt: string): Promise<void> => {
      await ctx.runMutation(internal.catalog.markChecked, { scryfallUpdatedAt });
    },
    recordPrices: async (catalog): Promise<void> => {
      const stored = await recordPrices(priceRecordDeps(ctx), catalog);
      console.log(`Recorded ${stored} changed prices.`);
    },
  });
}

/**
 * Local test backend only: publishes the fixture card list instead of
 * Scryfall's, so the e2e tests never download the real one
 * (`pnpm backend:setup` runs it).
 */
export const publishFixture = internalAction({
  args: {},
  returns: v.null(),
  handler: async (ctx) => {
    if (!testMode(env)) throw new Error("the fixture card list is only for a local test backend");
    await publish(ctx, catalogFileOf(fixturePrintings), "fixture");
    return null;
  },
});
