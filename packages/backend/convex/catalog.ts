/**
 * The card list (decision mtg-i1y.76): which one is current, recording a new
 * one, and serving it to devices. Built by `catalogBuild.refresh`.
 */
import { v } from "convex/values";
import { env, httpAction, internalMutation, internalQuery } from "./_generated/server";
import { internal } from "./_generated/api";
import { publicQuery } from "./lib/functions";

/** How many card lists stay stored: the current one, and the one before for devices mid-download (D8). */
const KEEP = 2;

export const latest = internalQuery({
  args: {},
  returns: v.union(
    v.object({ version: v.string(), schemaVersion: v.number(), scryfallUpdatedAt: v.string() }),
    v.null(),
  ),
  handler: async (ctx) => {
    const row = await ctx.db.query("catalogs").order("desc").first();
    return row
      ? {
          version: row.version,
          schemaVersion: row.schemaVersion,
          scryfallUpdatedAt: row.scryfallUpdatedAt,
        }
      : null;
  },
});

export const record = internalMutation({
  args: {
    version: v.string(),
    schemaVersion: v.number(),
    storageId: v.id("_storage"),
    scryfallUpdatedAt: v.string(),
    cards: v.number(),
    printings: v.number(),
    bytes: v.number(),
  },
  returns: v.null(),
  handler: async (ctx, row) => {
    await ctx.db.insert("catalogs", row);
    const old = (await ctx.db.query("catalogs").order("desc").collect()).slice(KEEP);
    for (const stale of old) {
      await ctx.storage.delete(stale.storageId);
      await ctx.db.delete(stale._id);
    }
    return null;
  },
});

export const markChecked = internalMutation({
  args: { scryfallUpdatedAt: v.string() },
  returns: v.null(),
  handler: async (ctx, { scryfallUpdatedAt }) => {
    const row = await ctx.db.query("catalogs").order("desc").first();
    if (row) await ctx.db.patch(row._id, { scryfallUpdatedAt });
    return null;
  },
});

/**
 * The current card list's version and where to download it; null until the
 * first build. No sign-in: the list is public, and someone looking at a
 * public deck without an account needs it (decision mtg-i1y.119).
 */
export const current = publicQuery({
  args: {},
  returns: v.union(v.object({ version: v.string(), url: v.string(), bytes: v.number() }), v.null()),
  handler: async (ctx) => {
    const row = await ctx.db.query("catalogs").order("desc").first();
    if (!row) return null;
    const url = `${env.CONVEX_SITE_URL}/catalog?v=${encodeURIComponent(row.version)}`;
    return { version: row.version, url, bytes: row.bytes };
  },
});

export const fileByVersion = internalQuery({
  args: { version: v.string() },
  returns: v.union(v.id("_storage"), v.null()),
  handler: async (ctx, { version }) => {
    const row = await ctx.db
      .query("catalogs")
      .withIndex("by_version", (q) => q.eq("version", version))
      // Newest first: the test backend republishes its fixture list under the same version.
      .order("desc")
      .first();
    return row?.storageId ?? null;
  },
});

/**
 * GET /catalog?v=<version>: the gzipped card list. The card data is public
 * (it is Scryfall's), so no sign-in; a version never changes, so browsers and
 * phones may keep it as long as they like.
 */
export const catalogRoute = httpAction(async (ctx, request) => {
  const version = new URL(request.url).searchParams.get("v");
  const storageId = version
    ? await ctx.runQuery(internal.catalog.fileByVersion, { version })
    : null;
  const file = storageId ? await ctx.storage.get(storageId) : null;
  if (!file) return new Response(null, { status: 404, headers: CORS });
  return new Response(file, {
    headers: {
      ...CORS,
      "Content-Type": "application/json",
      "Content-Encoding": "gzip",
      "Cache-Control": "public, max-age=31536000, immutable",
    },
  });
});

const CORS = { "Access-Control-Allow-Origin": "*" };
