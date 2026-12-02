// Composition root (rule A3): the only place real port implementations are chosen.
import type { VaultDeps } from "@mtg/core";
import { FixtureCatalog, fixturePrintings } from "@mtg/core/fakes";
import { SqliteEventStore } from "@mtg/store-sqlite";
import { randomUUID } from "expo-crypto";
import { openDatabaseAsync } from "expo-sqlite";

// Tracer 3: events live in SQLite on the device (OPFS in the browser).
// The catalog is still the fixture set; the Scryfall catalog comes with its own slice.
export async function createVaultDeps(): Promise<VaultDeps> {
  const db = await openDatabaseAsync("vault.db");
  return {
    store: await SqliteEventStore.open(db),
    catalog: new FixtureCatalog(fixturePrintings),
    clock: { now: () => new Date().toISOString() },
    ids: { next: () => randomUUID() },
  };
}
