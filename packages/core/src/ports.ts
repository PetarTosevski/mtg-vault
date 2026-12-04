import type { CardPrinting, EventId, PrintingId, VaultEvent } from "@mtg/protocol";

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

/** One page of a pull: events oldest first, and where the next pull continues. */
export interface PullPage {
  events: VaultEvent[];
  /** Pass to the next pull. Unchanged when there was nothing new. */
  cursor: string | null;
}

/**
 * The server side of sync, for the signed-in account. Pushing an event the
 * server already has does nothing (rule 11). Implementations parse what they
 * receive (rule 6) and pass `describeSyncTransportContract`.
 */
export interface SyncTransport {
  push(events: readonly VaultEvent[]): Promise<void>;
  /** The account's events after `cursor` (null: from the start), at most `limit`. */
  pull(cursor: string | null, limit: number): Promise<PullPage>;
}

/**
 * The local side of sync, kept by the event store: which local events the
 * server has not acknowledged, and how far this device has pulled. Passes
 * `describeSyncLogContract`.
 */
export interface SyncLog {
  /** Local events the server has not acknowledged yet, oldest first, at most `limit`. */
  unpushed(limit: number): Promise<VaultEvent[]>;
  countUnpushed(): Promise<number>;
  markPushed(ids: readonly EventId[]): Promise<void>;
  /**
   * Stores events pulled from the server (skipping ids already here, which
   * also count as pushed) together with the new cursor, in one step.
   * Returns how many events were new to this device.
   */
  appendPulled(events: readonly VaultEvent[], cursor: string | null): Promise<number>;
  cursor(): Promise<string | null>;
}

/**
 * This device's copy of an account's collection, for signing out (decision
 * mtg-i1y.67): how much has not reached the server, and erasing the copy.
 */
export interface DeviceCopy {
  /** Changes made on this device that the server does not have yet. */
  pendingChanges(): Promise<number>;
  /** Removes the account's collection from this device. The server copy stays. */
  erase(): Promise<void>;
}
