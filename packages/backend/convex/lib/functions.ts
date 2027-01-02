/**
 * The only builders for client-callable functions: each one requires a
 * signed-in account and puts its id on `ctx.userId`, so no function can
 * forget the check. Raw `query` / `mutation` are imported only here (lint
 * enforces it); `internal*` builders stay raw. Pattern from convex-helpers:
 * https://stack.convex.dev/wrappers-as-middleware-authentication
 */
import { getAuthUserId } from "@convex-dev/auth/server";
import {
  customAction,
  customCtx,
  customMutation,
  customQuery,
} from "convex-helpers/server/customFunctions";
import type { Id } from "../_generated/dataModel";
// eslint-disable-next-line no-restricted-imports -- the one place raw builders are allowed
import { action, mutation, query } from "../_generated/server";
import type { QueryCtx } from "../_generated/server";
import { backendError } from "./errors";

async function signedIn(ctx: Pick<QueryCtx, "auth">): Promise<{ userId: Id<"users"> }> {
  const userId = await getAuthUserId(ctx);
  if (userId === null) throw backendError("NOT_SIGNED_IN");
  return { userId };
}

export const userQuery = customQuery(query, customCtx(signedIn));
/**
 * For the few queries anyone may ask without an account: the card list's
 * version, which is public data, and a deck its owner made public. Whatever a
 * query built with it returns is seen by the whole internet.
 */
export const publicQuery = query;
export const userMutation = customMutation(mutation, customCtx(signedIn));
export const userAction = customAction(action, customCtx(signedIn));
