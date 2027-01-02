// Composition root (rule A3) for the web build. Several tabs can be open; only
// one can hold the SQLite database (OPFS), so they share it through
// TabSharedEventStore (decision mtg-i1y.64). The owning tab also runs sync.
import { SqliteEventStore } from "@mtg/store-sqlite";
import { CacheStorageCatalogCache, TabSharedEventStore } from "@mtg/store-tabs";
import { ConvexPriceHistory } from "@mtg/sync-convex";
import type { ConvexReactClient } from "convex/react";
import { randomUUID } from "expo-crypto";
import { openDatabaseAsync } from "expo-sqlite";
import { databaseName, startAccountSync } from "./account-sync.ts";
import { startCatalog } from "./catalog-sync.ts";
import { gameStore } from "./game-store.ts";
import { deckLoader, preconLoader, sharedLoader } from "./load-deck.ts";
import { localStore } from "./local-store";
import { browserChannel, webLock } from "./browser-tabs.ts";
import { vaultDeps } from "./services.ts";
import type { AppServices } from "./services.ts";

export async function createAppServices(
  accountId: string,
  convex: ConvexReactClient,
): Promise<AppServices> {
  // Every tab reads the card list from the browser's Cache API, shared by the
  // site's tabs (the SQLite database can only be held by one).
  const cards = await startCatalog(new CacheStorageCatalogCache(globalThis.caches), convex);
  let stopSync = () => {};
  const shared: TabSharedEventStore = TabSharedEventStore.start({
    tabId: randomUUID(),
    channel: browserChannel(`mtg-vault:${accountId}`),
    lock: webLock(`mtg-vault-database:${accountId}`),
    openStore: async () => {
      const log = await SqliteEventStore.open(await openDatabaseAsync(databaseName(accountId)));
      const sync = startAccountSync(log, convex, (refused) => {
        shared.announceExternalChange();
        shared.announceRefused(refused);
      });
      stopSync = sync.stop;
      return sync.store;
    },
  });
  return {
    deps: vaultDeps(shared, cards.catalog),
    device: shared,
    onExternalChange: (listener) => shared.onExternalChange(listener),
    onRefused: (listener) => shared.onRefused(listener),
    catalogStatus: {
      current: () => cards.catalog.status,
      onChange: (listener) => cards.catalog.onStatus(listener),
    },
    loadDeck: deckLoader(convex),
    loadPrecons: preconLoader(convex),
    loadShared: sharedLoader(convex),
    games: gameStore(localStore),
    prices: new ConvexPriceHistory(convex),
    close: () => {
      stopSync();
      cards.stop();
      shared.close();
    },
  };
}
