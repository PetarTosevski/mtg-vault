// Composition root (rule A3) for the web build. Several tabs can be open; only
// one can hold the SQLite database (OPFS), so they share it through
// TabSharedEventStore (decision mtg-i1y.64). The owning tab also runs sync.
import type { RefusedChange } from "@mtg/core";
import { SqliteEventStore } from "@mtg/store-sqlite";
import { CacheStorageCatalogCache, TabSharedEventStore } from "@mtg/store-tabs";
import type { ConvexReactClient } from "convex/react";
import { randomUUID } from "expo-crypto";
import { openDatabaseAsync } from "expo-sqlite";
import { databaseName, startAccountSync } from "./account-sync.ts";
import { startCatalog } from "./catalog-sync.ts";
import { browserChannel, webLock } from "./browser-tabs.ts";
import { listeners, vaultDeps } from "./services.ts";
import type { AppServices } from "./services.ts";

export async function createAppServices(
  accountId: string,
  convex: ConvexReactClient,
): Promise<AppServices> {
  // Every tab reads the card list from the browser's Cache API, shared by the
  // site's tabs (the SQLite database can only be held by one).
  const cards = await startCatalog(new CacheStorageCatalogCache(globalThis.caches), convex);
  let stopSync = () => {};
  const refusals = listeners<[readonly RefusedChange[]]>();
  const shared: TabSharedEventStore = TabSharedEventStore.start({
    tabId: randomUUID(),
    channel: browserChannel(`mtg-vault:${accountId}`),
    lock: webLock(`mtg-vault-database:${accountId}`),
    openStore: async () => {
      const log = await SqliteEventStore.open(await openDatabaseAsync(databaseName(accountId)));
      const sync = startAccountSync(log, convex, (refused) => {
        shared.announceExternalChange();
        if (refused.length > 0) refusals.call(refused);
      });
      stopSync = sync.stop;
      return sync.store;
    },
  });
  return {
    deps: vaultDeps(shared, cards.catalog),
    device: shared,
    onExternalChange: (listener) => shared.onExternalChange(listener),
    onRefused: refusals.add,
    catalogStatus: {
      current: () => cards.catalog.status,
      onChange: (listener) => cards.catalog.onStatus(listener),
    },
    close: () => {
      stopSync();
      cards.stop();
      shared.close();
    },
  };
}
