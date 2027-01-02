import { Username } from "@mtg/protocol";
import { v } from "convex/values";
import type { Id } from "./_generated/dataModel";
import type { QueryCtx } from "./_generated/server";
import { backendError } from "./lib/errors";
import { userMutation, userQuery } from "./lib/functions";

/** The username an account chose; null when it has none yet. */
export async function usernameOf(ctx: QueryCtx, ownerId: Id<"users">): Promise<string | null> {
  const row = await ctx.db
    .query("usernames")
    .withIndex("by_owner", (q) => q.eq("ownerId", ownerId))
    .unique();
  return row?.name ?? null;
}

/**
 * The signed-in account: its id (devices keep one local database per
 * account) and its username, null until it chooses one (decision mtg-i1y.120).
 */
export const me = userQuery({
  args: {},
  returns: v.object({ id: v.id("users"), username: v.union(v.string(), v.null()) }),
  handler: async (ctx) => ({ id: ctx.userId, username: await usernameOf(ctx, ctx.userId) }),
});

/**
 * Chooses or changes the caller's username. USERNAME_INVALID for one that is
 * not 3 to 20 letters, digits and underscores; USERNAME_TAKEN when another
 * account has it, whatever its capitals. Mutations are serializable, so two
 * accounts asking for one name at once cannot both get it.
 */
export const setUsername = userMutation({
  args: { username: v.string() },
  returns: v.null(),
  handler: async (ctx, args) => {
    const name = Username.safeParse(args.username.trim());
    if (!name.success) throw backendError("USERNAME_INVALID");
    const lower = name.data.toLowerCase();
    const holder = await ctx.db
      .query("usernames")
      .withIndex("by_lower", (q) => q.eq("lower", lower))
      .unique();
    if (holder && holder.ownerId !== ctx.userId) throw backendError("USERNAME_TAKEN");
    const mine = await ctx.db
      .query("usernames")
      .withIndex("by_owner", (q) => q.eq("ownerId", ctx.userId))
      .unique();
    if (mine) await ctx.db.patch(mine._id, { name: name.data, lower });
    else await ctx.db.insert("usernames", { ownerId: ctx.userId, name: name.data, lower });
    return null;
  },
});
