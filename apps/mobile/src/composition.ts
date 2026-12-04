// Composition root (rule A3) for phones: the only place real port implementations are chosen.
// The web build uses composition.web.ts instead (Metro picks it by platform).
import { SqliteEventStore } from "@mtg/store-sqlite";
import type { ConvexReactClient } from "convex/react";
import { openDatabaseAsync } from "expo-sqlite";
import { databaseName, startAccountSync } from "./account-sync.ts";
import { vaultDeps } from "./services.ts";
import type { AppServices } from "./services.ts";

export async function createAppServices(
  accountId: string,
  convex: ConvexReactClient,
): Promise<AppServices> {
  const log = await SqliteEventStore.open(await openDatabaseAsync(databaseName(accountId)));
  const listeners = new Set<() => void>();
  const sync = startAccountSync(log, convex, () => {
    for (const listener of listeners) listener();
  });
  return {
    deps: vaultDeps(sync.store),
    device: sync.store,
    onExternalChange: (listener) => {
      listeners.add(listener);
      return () => listeners.delete(listener);
    },
    close: sync.stop,
  };
}
