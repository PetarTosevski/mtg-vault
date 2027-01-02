// Composition root (rule A3) for phones: the only place real port implementations are chosen.
// The web build uses composition.web.ts instead (Metro picks it by platform).
import type { RefusedChange } from "@mtg/core";
import { SqliteCatalogCache, SqliteEventStore } from "@mtg/store-sqlite";
import { ConvexPriceHistory } from "@mtg/sync-convex";
import type { ConvexReactClient } from "convex/react";
import { openDatabaseAsync } from "expo-sqlite";
import { databaseName, startAccountSync } from "./account-sync.ts";
import { startCatalog } from "./catalog-sync.ts";
import { gameStore } from "./game-store.ts";
import { deckLoader, preconLoader, sharedLoader } from "./load-deck.ts";
import { localStore } from "./local-store";
import { listeners, vaultDeps } from "./services.ts";
import type { AppServices } from "./services.ts";

export async function createAppServices(
  accountId: string,
  convex: ConvexReactClient,
): Promise<AppServices> {
  const log = await SqliteEventStore.open(await openDatabaseAsync(databaseName(accountId)));
  // One card list per device, shared by its accounts (decision mtg-i1y.26).
  const cards = await startCatalog(
    await SqliteCatalogCache.open(await openDatabaseAsync("catalog.db")),
    convex,
  );
  const changed = listeners<[]>();
  const refusals = listeners<[readonly RefusedChange[]]>();
  const sync = startAccountSync(log, convex, (refused) => {
    changed.call();
    if (refused.length > 0) refusals.call(refused);
  });
  return {
    deps: vaultDeps(sync.store, cards.catalog),
    device: sync.store,
    onExternalChange: changed.add,
    onRefused: refusals.add,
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
      sync.stop();
      cards.stop();
    },
  };
}
