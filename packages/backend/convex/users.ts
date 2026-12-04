import { v } from "convex/values";
import { userQuery } from "./lib/functions";

/** The signed-in account's id: devices keep one local database per account. */
export const me = userQuery({
  args: {},
  returns: v.object({ id: v.id("users") }),
  handler: (ctx) => Promise.resolve({ id: ctx.userId }),
});
