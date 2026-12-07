// Composition root (rule A3) for phones: the only place real port implementations are chosen.
// The web build uses composition.web.ts instead (Metro picks it by platform).
import type { RefusedChange } from "@mtg/core";
import { SqliteEventStore } from "@mtg/store-sqlite";
import type { ConvexReactClient } from "convex/react";
import { openDatabaseAsync } from "expo-sqlite";
import { databaseName, startAccountSync } from "./account-sync.ts";
import { listeners, vaultDeps } from "./services.ts";
import type { AppServices } from "./services.ts";

export async function createAppServices(
  accountId: string,
  convex: ConvexReactClient,
): Promise<AppServices> {
  const log = await SqliteEventStore.open(await openDatabaseAsync(databaseName(accountId)));
  const changed = listeners<[]>();
  const refusals = listeners<[readonly RefusedChange[]]>();
  const sync = startAccountSync(log, convex, (refused) => {
    changed.call();
    if (refused.length > 0) refusals.call(refused);
  });
  return {
    deps: vaultDeps(sync.store),
    device: sync.store,
    onExternalChange: changed.add,
    onRefused: refusals.add,
    close: sync.stop,
  };
}
