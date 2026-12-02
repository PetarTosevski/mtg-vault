// Composition root (rule A3) for the web build. Several tabs can be open; only
// one can hold the SQLite database (OPFS), so they share it through
// TabSharedEventStore (decision mtg-i1y.64).
import { SqliteEventStore } from "@mtg/store-sqlite";
import { TabSharedEventStore } from "@mtg/store-tabs";
import { randomUUID } from "expo-crypto";
import { openDatabaseAsync } from "expo-sqlite";
import { browserChannel, webLock } from "./browser-tabs.ts";
import { vaultDeps } from "./services.ts";
import type { AppServices } from "./services.ts";

export function createAppServices(): Promise<AppServices> {
  const store = TabSharedEventStore.start({
    tabId: randomUUID(),
    channel: browserChannel("mtg-vault"),
    lock: webLock("mtg-vault-database"),
    openStore: async () => SqliteEventStore.open(await openDatabaseAsync("vault.db")),
  });
  return Promise.resolve({
    deps: vaultDeps(store),
    onExternalChange: (listener) => store.onExternalChange(listener),
  });
}
