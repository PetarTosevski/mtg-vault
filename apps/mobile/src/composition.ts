// Composition root (rule A3): the only place real port implementations are chosen.
import type { VaultDeps } from "@mtg/core";
import { FixtureCatalog, InMemoryEventStore, fixturePrintings } from "@mtg/core/fakes";
import { randomUUID } from "expo-crypto";

// Tracer 2: events live in memory and the catalog is the fixture set.
// Tracer 3 swaps in the SQLite store; the Scryfall catalog comes with its own slice.
export function createVaultDeps(): VaultDeps {
  return {
    store: new InMemoryEventStore(),
    catalog: new FixtureCatalog(fixturePrintings),
    clock: { now: () => new Date().toISOString() },
    ids: { next: () => randomUUID() },
  };
}
