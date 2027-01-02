/* eslint-disable */
/**
 * Generated `api` utility.
 *
 * THIS CODE IS AUTOMATICALLY GENERATED.
 *
 * To regenerate, run `npx convex dev`.
 * @module
 */

import type * as auth from "../auth.js";
import type * as catalog from "../catalog.js";
import type * as catalogBuild from "../catalogBuild.js";
import type * as crons from "../crons.js";
import type * as deckLinks from "../deckLinks.js";
import type * as events from "../events.js";
import type * as http from "../http.js";
import type * as lib_catalogRefresh from "../lib/catalogRefresh.js";
import type * as lib_codeEmail from "../lib/codeEmail.js";
import type * as lib_collection from "../lib/collection.js";
import type * as lib_errors from "../lib/errors.js";
import type * as lib_functions from "../lib/functions.js";
import type * as lib_priceRecord from "../lib/priceRecord.js";
import type * as lib_spellbookCombos from "../lib/spellbookCombos.js";
import type * as lib_testMode from "../lib/testMode.js";
import type * as precons from "../precons.js";
import type * as prices from "../prices.js";
import type * as publicBinders from "../publicBinders.js";
import type * as publicDecks from "../publicDecks.js";
import type * as testCodes from "../testCodes.js";
import type * as users from "../users.js";

import type {
  ApiFromModules,
  FilterApi,
  FunctionReference,
} from "convex/server";

declare const fullApi: ApiFromModules<{
  auth: typeof auth;
  catalog: typeof catalog;
  catalogBuild: typeof catalogBuild;
  crons: typeof crons;
  deckLinks: typeof deckLinks;
  events: typeof events;
  http: typeof http;
  "lib/catalogRefresh": typeof lib_catalogRefresh;
  "lib/codeEmail": typeof lib_codeEmail;
  "lib/collection": typeof lib_collection;
  "lib/errors": typeof lib_errors;
  "lib/functions": typeof lib_functions;
  "lib/priceRecord": typeof lib_priceRecord;
  "lib/spellbookCombos": typeof lib_spellbookCombos;
  "lib/testMode": typeof lib_testMode;
  precons: typeof precons;
  prices: typeof prices;
  publicBinders: typeof publicBinders;
  publicDecks: typeof publicDecks;
  testCodes: typeof testCodes;
  users: typeof users;
}>;

/**
 * A utility for referencing Convex functions in your app's public API.
 *
 * Usage:
 * ```js
 * const myFunctionReference = api.myModule.myFunction;
 * ```
 */
export declare const api: FilterApi<
  typeof fullApi,
  FunctionReference<any, "public">
>;

/**
 * A utility for referencing Convex functions in your app's internal API.
 *
 * Usage:
 * ```js
 * const myFunctionReference = internal.myModule.myFunction;
 * ```
 */
export declare const internal: FilterApi<
  typeof fullApi,
  FunctionReference<any, "internal">
>;

export declare const components: {
  rateLimiter: import("@convex-dev/rate-limiter/_generated/component.js").ComponentApi<"rateLimiter">;
};
