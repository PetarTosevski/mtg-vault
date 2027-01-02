import type { SyncedCatalog } from "@mtg/core";
import { CacheStorageCatalogCache } from "@mtg/store-tabs";
import type { ConvexReactClient } from "convex/react";
import { startCatalog } from "./catalog-sync.ts";

/** The card list for someone who is not signed in (decision mtg-i1y.119): the browser's own, as every account's. */
export function openGuestCatalog(
  convex: ConvexReactClient,
): Promise<{ catalog: SyncedCatalog; stop: () => void }> {
  return startCatalog(new CacheStorageCatalogCache(globalThis.caches), convex);
}
