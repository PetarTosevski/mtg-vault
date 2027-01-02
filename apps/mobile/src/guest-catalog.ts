import type { SyncedCatalog } from "@mtg/core";
import { SqliteCatalogCache } from "@mtg/store-sqlite";
import type { ConvexReactClient } from "convex/react";
import { openDatabaseAsync } from "expo-sqlite";
import { startCatalog } from "./catalog-sync.ts";

/** The card list for someone who is not signed in (decision mtg-i1y.119): the device's own, as every account's. */
export async function openGuestCatalog(
  convex: ConvexReactClient,
): Promise<{ catalog: SyncedCatalog; stop: () => void }> {
  return startCatalog(await SqliteCatalogCache.open(await openDatabaseAsync("catalog.db")), convex);
}
