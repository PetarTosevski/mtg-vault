import type {
  CardPrinting,
  CardRules,
  CardText,
  EventId,
  OracleId,
  PriceDay,
  PrintingId,
  TwoCardCombo,
  ValueDay,
  VaultEvent,
} from "@mtg/protocol";
import type { CardQuery, SearchedCard } from "./card-query.ts";
import type { CollectionErrorCode } from "./errors.ts";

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
  /**
   * Cards whose name contains `query`, ignoring case: each card once, as its
   * default printing (decision mtg-i1y.75), names starting with the query first.
   */
  searchByName(query: string): Promise<CardPrinting[]>;
  /**
   * Cards a typed query finds (tracer S1c): each card once, as its default
   * printing if that matches and else the newest that does; names starting
   * with the first word asked of the name first, then names with a word that
   * does. Nothing for a query that asks nothing.
   */
  search(query: CardQuery<SearchedCard>): Promise<CardPrinting[]>;
  /**
   * The card with exactly this name, ignoring case, as its default printing: a
   * card with two faces or halves also by the first one's name (tracer I2).
   */
  findByName(name: string): Promise<CardPrinting | undefined>;
  /**
   * The card a camera read this name off, as its default printing (tracer
   * P2): accents, punctuation and case do not count, and one character in
   * five may be wrong, three at most. A card with two faces also by its first
   * one's name. Undefined when no name is that close, or when two cards'
   * names are equally close and neither is the name itself.
   */
  findByNameRead(name: string): Promise<CardPrinting | undefined>;
  /** Every printing of a card, newest first ("more printings"); empty for an unknown card. */
  printingsOf(oracleId: OracleId): Promise<CardPrinting[]>;
  /**
   * What deck checks need to know about a printing's card. Undefined for an
   * unknown printing, or while the device still has a card list without it.
   */
  rulesOf(id: PrintingId): Promise<CardRules | undefined>;
  /**
   * What a search asks about a printing's card: rules text, costs, colours and
   * numbers (tracer S1b). Undefined for an unknown printing, or while the
   * device still has a card list without it.
   */
  textOf(id: PrintingId): Promise<CardText | undefined>;
  /**
   * The two-card combos both of whose cards are among `cards`, by id (tracer
   * C1, decision mtg-i1y.111). Undefined while the device's card list does
   * not say which cards combine.
   */
  combosAmong(cards: readonly OracleId[]): Promise<TwoCardCombo[] | undefined>;
}

/**
 * The prices recorded for printings over time (tracer PH1). Implementations
 * pass `describePriceHistoryContract`.
 */
export interface PriceHistory {
  /**
   * The days recorded for a printing, oldest first; none for a printing no
   * prices were recorded for. Throws PRICE_HISTORY_NOT_REACHED when they
   * cannot be read.
   */
  daysOf(id: PrintingId): Promise<PriceDay[]>;
  /**
   * What the account's collection was worth on each recorded day, oldest
   * first (tracer V3); none before the first daily run. Throws
   * PRICE_HISTORY_NOT_REACHED when they cannot be read.
   */
  valueDays(): Promise<ValueDay[]>;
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

/** A pushed event the server did not store, because it breaks a collection rule there. */
export interface Refusal {
  readonly id: EventId;
  readonly code: CollectionErrorCode;
}

/**
 * The server side of sync, for the signed-in account. Pushing an event the
 * server already has does nothing (rule 11). The server checks every new
 * event against where it knows each copy is, in order, and refuses one that
 * breaks a rule there (a move decided on a stale view): the others are
 * stored. Implementations parse what they receive (rule 6) and pass
 * `describeSyncTransportContract`.
 */
export interface SyncTransport {
  /** Resolves to the events refused; every other pushed event is stored. */
  push(events: readonly VaultEvent[]): Promise<Refusal[]>;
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
   * Removes local events the server refused, so this device's history stays
   * the same as everyone else's (decision mtg-i1y.55: a refused change rolls
   * back with a notice). Only unpushed events are ever removed.
   */
  discard(ids: readonly EventId[]): Promise<void>;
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

/**
 * Where this device keeps the downloaded card list between visits (decision
 * mtg-i1y.26: the catalog is always on the device), as the file's JSON text.
 * Shared by every account on the device. Passes `describeCatalogCacheContract`.
 */
export interface CatalogCache {
  /** The stored card list, or null when none was stored yet. */
  read(): Promise<string | null>;
  /** Replaces the stored card list. */
  write(json: string): Promise<void>;
}

/** The newest card list the server offers. */
export interface CatalogOffer {
  readonly version: string;
  readonly url: string;
  /** Download size in bytes. */
  readonly bytes: number;
}

/**
 * The server side of the card list (decision mtg-i1y.76). Implementations
 * pass `describeCatalogSourceContract`.
 */
export interface CatalogSource {
  /** The newest card list, or null when the server has none yet. */
  current(): Promise<CatalogOffer | null>;
  /** Downloads a card list: its JSON, not yet validated (the caller parses it). */
  download(offer: CatalogOffer): Promise<unknown>;
}
