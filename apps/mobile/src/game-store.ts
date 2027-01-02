import { GoldfishRecord } from "@mtg/protocol";
import type { DeckId } from "@mtg/protocol";
import type { LocalStore } from "./local-store.ts";

/** The goldfish game of each deck, kept on this device only (decision mtg-i1y.117). */
export interface GameStore {
  /** The deck's game; null for none, or one this version of the app cannot read (rules 6, 7). */
  load(deckId: DeckId): Promise<GoldfishRecord | null>;
  save(record: GoldfishRecord): Promise<void>;
}

const keyOf = (deckId: DeckId) => `goldfish:${deckId}`;

export function gameStore(local: LocalStore): GameStore {
  return {
    async load(deckId) {
      const stored = await local.get(keyOf(deckId));
      if (stored === null) return null;
      let read: unknown;
      try {
        read = JSON.parse(stored);
      } catch {
        return null;
      }
      const record = GoldfishRecord.safeParse(read);
      return record.success && record.data.deckId === deckId ? record.data : null;
    },
    save: (record) => local.set(keyOf(record.deckId), JSON.stringify(record)),
  };
}

/** A store that forgets when the app closes: tests, and nothing else. */
export function memoryLocalStore(): LocalStore {
  const kept = new Map<string, string>();
  return {
    get: (key) => Promise.resolve(kept.get(key) ?? null),
    set: (key, value) => {
      kept.set(key, value);
      return Promise.resolve();
    },
    remove: (key) => {
      kept.delete(key);
      return Promise.resolve();
    },
  };
}
