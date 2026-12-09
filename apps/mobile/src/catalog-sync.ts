import { api } from "@mtg/backend/api";
import { SyncedCatalog } from "@mtg/core";
import type { CatalogCache } from "@mtg/core";
import { ConvexCatalogSource } from "@mtg/sync-convex";
import type { ConvexReactClient } from "convex/react";

/**
 * The device's card list (decisions mtg-i1y.26, .76): opens from `cache` and
 * downloads a newer list whenever the server announces one (a live query), so
 * a list published while the app is open arrives without a restart. A failed
 * download is retried at the next announcement or start; the list in use stays.
 */
export async function startCatalog(
  cache: CatalogCache,
  convex: ConvexReactClient,
): Promise<{ catalog: SyncedCatalog; stop: () => void }> {
  const catalog = await SyncedCatalog.open({ cache, source: new ConvexCatalogSource(convex) });
  const update = () => {
    catalog.update().catch((error: unknown) => console.warn("Card list update failed.", error));
  };
  const unwatch = convex.watchQuery(api.catalog.current, {}).onUpdate(update);
  update();
  return { catalog, stop: unwatch };
}
