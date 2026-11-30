import type { CardPrinting, PrintingId, VaultEvent } from "@mtg/protocol";

/**
 * The append-only collection log (rule 8, D3). Appending an event whose id is
 * already stored does nothing (rule 11). Implementations parse what they read
 * (rule 6) and pass `describeEventStoreContract`.
 */
export interface EventStore {
  /** Stores the events in order, skipping ids already stored. */
  append(events: readonly VaultEvent[]): Promise<void>;
  /** Every stored event, in the order it was first appended. */
  readAll(): Promise<VaultEvent[]>;
}

/** Card data lookups. Implementations pass `describeCardCatalogContract`. */
export interface CardCatalog {
  getPrinting(id: PrintingId): Promise<CardPrinting | undefined>;
  /** Printings whose name contains `query`, ignoring case. */
  searchByName(query: string): Promise<CardPrinting[]>;
}

/** The current time as an ISO 8601 UTC string (rule 2, C4). */
export interface Clock {
  now(): string;
}

/** Fresh UUIDs for events and copies (rule 2, C4). */
export interface IdGenerator {
  next(): string;
}
