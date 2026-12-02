// Composition root (rule A3) for phones: the only place real port implementations are chosen.
// The web build uses composition.web.ts instead (Metro picks it by platform).
import { SqliteEventStore } from "@mtg/store-sqlite";
import { openDatabaseAsync } from "expo-sqlite";
import { vaultDeps } from "./services.ts";
import type { AppServices } from "./services.ts";

export async function createAppServices(): Promise<AppServices> {
  const store = await SqliteEventStore.open(await openDatabaseAsync("vault.db"));
  // One app instance per phone: nothing else writes to this database.
  return { deps: vaultDeps(store), onExternalChange: () => () => undefined };
}
