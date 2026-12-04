// Composition root (rule A3) for the web build. Several tabs can be open; only
// one can hold the SQLite database (OPFS), so they share it through
// TabSharedEventStore (decision mtg-i1y.64). The owning tab also runs sync.
import { SqliteEventStore } from "@mtg/store-sqlite";
import { TabSharedEventStore } from "@mtg/store-tabs";
import type { ConvexReactClient } from "convex/react";
import { randomUUID } from "expo-crypto";
import { openDatabaseAsync } from "expo-sqlite";
import { databaseName, startAccountSync } from "./account-sync.ts";
import { browserChannel, webLock } from "./browser-tabs.ts";
import { vaultDeps } from "./services.ts";
import type { AppServices } from "./services.ts";

export function createAppServices(
  accountId: string,
  convex: ConvexReactClient,
): Promise<AppServices> {
  let stopSync = () => {};
  const shared: TabSharedEventStore = TabSharedEventStore.start({
    tabId: randomUUID(),
    channel: browserChannel(`mtg-vault:${accountId}`),
    lock: webLock(`mtg-vault-database:${accountId}`),
    openStore: async () => {
      const log = await SqliteEventStore.open(await openDatabaseAsync(databaseName(accountId)));
      const sync = startAccountSync(log, convex, () => shared.announceExternalChange());
      stopSync = sync.stop;
      return sync.store;
    },
  });
  return Promise.resolve({
    deps: vaultDeps(shared),
    device: shared,
    onExternalChange: (listener) => shared.onExternalChange(listener),
    close: () => {
      stopSync();
      shared.close();
    },
  });
}
