/**
 * Test mode only: the fake sender stores each sign-in code here, and tests read
 * the newest one through `GET /test/code?email=...&secret=...` (convex/http.ts).
 */
import { v } from "convex/values";
import { env, httpAction, internalMutation, internalQuery } from "./_generated/server";
import { internal } from "./_generated/api";
import { normalizeEmail } from "@mtg/protocol";
import { testMode, testSecretMatches } from "./lib/testMode";

export const record = internalMutation({
  args: { email: v.string(), code: v.string() },
  returns: v.null(),
  handler: async (ctx, { email, code }) => {
    if (!testMode(env)) throw new Error("test codes are stored only on a local test backend");
    await ctx.db.insert("testCodes", { email: normalizeEmail(email) ?? email, code });
    // Local backends only: lets a developer sign in from the `pnpm backend:dev` output.
    console.log(`Test sign-in code for ${email}: ${code}`);
    return null;
  },
});

export const latest = internalQuery({
  args: { email: v.string() },
  returns: v.union(v.string(), v.null()),
  handler: async (ctx, { email }) => {
    const row = await ctx.db
      .query("testCodes")
      .withIndex("by_email", (q) => q.eq("email", normalizeEmail(email) ?? email))
      .order("desc")
      .first();
    return row?.code ?? null;
  },
});

/** Any failure is a plain 404, so a cloud deployment never reveals the route. */
export const codeRoute = httpAction(async (ctx, request) => {
  const url = new URL(request.url);
  const email = url.searchParams.get("email");
  if (!testSecretMatches(env, url.searchParams.get("secret")) || !email) {
    return new Response(null, { status: 404 });
  }
  const code = await ctx.runQuery(internal.testCodes.latest, { email });
  return code === null
    ? new Response(null, { status: 404 })
    : Response.json({ code }, { headers: { "Cache-Control": "no-store" } });
});
