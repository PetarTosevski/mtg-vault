import {
  CATALOG_SCHEMA_VERSION,
  CatalogFileV8,
  VaultEvent,
  columnsOf,
  rowRules,
} from "@mtg/protocol";
import type {
  CardPrinting,
  CardRules,
  CatalogFile,
  EventId,
  PriceDay,
  PrintingId,
  TwoCardCombo,
  ValueDay,
} from "@mtg/protocol";
import { MemoryCatalog } from "../catalog.ts";
import { emptyCollection, replay } from "../collection.ts";
import { VaultError } from "../errors.ts";
import type { CollectionState } from "../collection.ts";
import { FIXTURE_PRICES_AT, fixtureCombos, fixtureRules, fixtureTexts } from "./fixtures.ts";
import type {
  Clock,
  DeviceCopy,
  EventStore,
  IdGenerator,
  CatalogCache,
  PriceHistory,
  CatalogOffer,
  CatalogSource,
  PullPage,
  Refusal,
  SyncLog,
  SyncTransport,
} from "../ports.ts";

export class InMemoryEventStore implements EventStore, SyncLog, DeviceCopy {
  #events: VaultEvent[] = [];
  readonly #pushed = new Set<EventId>();
  #cursor: string | null = null;

  append(events: readonly VaultEvent[]): Promise<void> {
    for (const event of events) this.#add(event);
    return Promise.resolve();
  }

  unpushed(limit: number): Promise<VaultEvent[]> {
    return Promise.resolve(
      this.#events
        .filter((event) => !this.#pushed.has(event.id))
        .slice(0, limit)
        .map((event) => VaultEvent.parse(event)),
    );
  }

  countUnpushed(): Promise<number> {
    return Promise.resolve(this.#events.filter((event) => !this.#pushed.has(event.id)).length);
  }

  markPushed(ids: readonly EventId[]): Promise<void> {
    for (const id of ids) this.#pushed.add(id);
    return Promise.resolve();
  }

  discard(ids: readonly EventId[]): Promise<void> {
    const drop = new Set(ids);
    this.#events = this.#events.filter(
      (event) => this.#pushed.has(event.id) || !drop.has(event.id),
    );
    return Promise.resolve();
  }

  appendPulled(events: readonly VaultEvent[], cursor: string | null): Promise<number> {
    const parsed = events.map((event) => VaultEvent.parse(event));
    let added = 0;
    for (const event of parsed) {
      if (this.#add(event)) added += 1;
      this.#pushed.add(event.id);
    }
    this.#cursor = cursor;
    return Promise.resolve(added);
  }

  cursor(): Promise<string | null> {
    return Promise.resolve(this.#cursor);
  }

  pendingChanges(): Promise<number> {
    return this.countUnpushed();
  }

  erase(): Promise<void> {
    this.#events = [];
    this.#pushed.clear();
    this.#cursor = null;
    return Promise.resolve();
  }

  #add(event: VaultEvent): boolean {
    if (this.#events.some((stored) => stored.id === event.id)) return false;
    this.#events.push(VaultEvent.parse(event));
    return true;
  }

  readAll(): Promise<VaultEvent[]> {
    // Parsing returns fresh copies, like reading from real storage (rule 6).
    return Promise.resolve(this.#events.map((event) => VaultEvent.parse(event)));
  }
}

/**
 * A card list made from hand-picked printings: a `MemoryCatalog` over a
 * catalog file built from them. A card's first printing in the list is its
 * default; its printings are listed newest first.
 */
export class FixtureCatalog extends MemoryCatalog {
  constructor(
    printings: readonly CardPrinting[],
    version = "fixture",
    made: MadeFacts = {},
    combos: readonly TwoCardCombo[] | null = fixtureCombos,
  ) {
    super(catalogFileOf(printings, version, made, combos));
  }
}

/** Facts a test gives its own made-up cards, by oracle id; what it leaves out is a plain artifact's. */
export type MadeFacts = Readonly<
  Record<string, { typeLine?: string; text?: string; gameChanger?: true; tags?: CardRules["tags"] }>
>;

/** Facts for a made-up card: a colourless artifact. */
const PLAIN_RULES = {
  identity: "",
  typeLine: "Artifact",
  manaValue: 1,
  commander: "legal",
  legalities: "lllllll",
};

/** What a search asks about a made-up card: nothing but its cost. */
const PLAIN_TEXT = { manaCost: "{1}", colours: "", text: "" };

/**
 * A catalog file from printings (tests and the local test backend), with the
 * fixture cards' deck-building facts and what a search asks about them (other
 * cards are plain artifacts) and the printings' prices, all as of
 * `FIXTURE_PRICES_AT`, and with the fixture combos unless given others
 * (null for a list that does not say which cards combine).
 */
export function catalogFileOf(
  printings: readonly CardPrinting[],
  version = "fixture",
  made: MadeFacts = {},
  combos: readonly TwoCardCombo[] | null = fixtureCombos,
): CatalogFileV8 {
  const rulesOf = (oracleId: string) => {
    const found = fixtureRules.find((rules) => rules.oracleId === oracleId);
    if (found) return rowRules(found);
    const { typeLine, gameChanger, tags } = made[oracleId] ?? {};
    return {
      ...PLAIN_RULES,
      ...(typeLine === undefined ? {} : { typeLine }),
      ...(gameChanger ? { gameChanger } : {}),
      ...(tags ? { tags } : {}),
    };
  };
  const textOf = (oracleId: string) => {
    const text = made[oracleId]?.text;
    return (
      fixtureTexts.get(oracleId) ?? (text === undefined ? PLAIN_TEXT : { ...PLAIN_TEXT, text })
    );
  };
  const cards = new Map<string, CardPrinting[]>();
  for (const printing of printings) {
    cards.set(printing.oracleId, [...(cards.get(printing.oracleId) ?? []), printing]);
  }
  return CatalogFileV8.parse({
    schemaVersion: CATALOG_SCHEMA_VERSION,
    version,
    pricesAt: FIXTURE_PRICES_AT,
    ...(combos === null ? {} : { combos }),
    cards: [...cards.values()]
      .sort((a, b) => a[0]!.name.localeCompare(b[0]!.name))
      .map((list) => {
        const newest = [...list].sort((a, b) => b.releasedAt.localeCompare(a.releasedAt));
        const first = list[0]!;
        return [
          first.oracleId,
          first.name,
          newest.indexOf(first),
          newest.map((p) => [
            p.id,
            p.set,
            p.collectorNumber,
            p.rarity,
            p.releasedAt,
            columnsOf(p.prices ?? []),
          ]),
          rulesOf(first.oracleId),
          textOf(first.oracleId),
        ];
      }),
  });
}

/** A clock that only moves when told to. */
export class ManualClock implements Clock {
  #ms: number;

  constructor(start = "2026-11-30T12:00:00.000Z") {
    this.#ms = new Date(start).getTime();
  }

  now(): string {
    return new Date(this.#ms).toISOString();
  }

  advance(ms: number): void {
    this.#ms += ms;
  }
}

/** Predictable UUIDs: 00000000-0000-4000-8000-000000000001, ...002, ... */
export class SequentialIds implements IdGenerator {
  #n: number;

  /** `start` offsets the sequence, so two writers in one test never collide. */
  constructor(start = 0) {
    this.#n = start;
  }

  next(): string {
    this.#n += 1;
    return `00000000-0000-4000-8000-${this.#n.toString(16).padStart(12, "0")}`;
  }
}

/**
 * A sync server in memory: one log per account, events stored once per id
 * (rule 11), checked with the collection rules and refused when they break
 * one (tracer 5b), pulled by position. `transport(account)` is what a
 * signed-in device of that account talks to.
 */
export class FakeSyncServer {
  readonly #accounts = new Map<string, { log: VaultEvent[]; state: CollectionState }>();
  /** When false, every push and pull rejects, like a device without signal. */
  online = true;

  transport(account: string): SyncTransport {
    const stored = this.#accounts.get(account) ?? { log: [], state: emptyCollection };
    this.#accounts.set(account, stored);
    const { log } = stored;
    // Rejects (never throws synchronously) when offline, as a network call would.
    const call = <T>(work: () => T): Promise<T> =>
      Promise.resolve().then(() => {
        if (!this.online) throw new Error("offline");
        return work();
      });
    return {
      push: (events) =>
        call(() => {
          const parsed = events.map((event) => VaultEvent.parse(event));
          const fresh = parsed.filter((event) => !log.some((had) => had.id === event.id));
          const checked = replay(fresh, stored.state);
          stored.state = checked.state;
          const refused: Refusal[] = checked.skipped.map(({ event, code }) => ({
            id: event.id,
            code,
          }));
          for (const event of fresh) {
            const known = log.some((had) => had.id === event.id);
            if (!known && !refused.some((r) => r.id === event.id)) log.push(event);
          }
          return refused;
        }),
      pull: (cursor, limit) =>
        call((): PullPage => {
          const from = cursor === null ? 0 : Number(cursor);
          const events = log.slice(from, from + limit).map((event) => VaultEvent.parse(event));
          return { events, cursor: events.length > 0 ? String(from + events.length) : cursor };
        }),
    };
  }
}

/** A card-list cache in memory. */
export class InMemoryCatalogCache implements CatalogCache {
  #json: string | null = null;

  read(): Promise<string | null> {
    return Promise.resolve(this.#json);
  }

  write(json: string): Promise<void> {
    this.#json = json;
    return Promise.resolve();
  }
}

/** A card-list server in memory: `publish` makes a list the newest; `online` false fails every call. */
export class FakeCatalogServer implements CatalogSource {
  readonly #files = new Map<string, string>();
  #newest: CatalogOffer | null = null;
  online = true;
  downloads = 0;

  publish(file: CatalogFile): Promise<void> {
    const json = JSON.stringify(file);
    this.#files.set(file.version, json);
    this.#newest = { version: file.version, url: `fake://${file.version}`, bytes: json.length };
    return Promise.resolve();
  }

  current(): Promise<CatalogOffer | null> {
    return this.#call(() => this.#newest);
  }

  download(offer: CatalogOffer): Promise<unknown> {
    return this.#call(() => {
      this.downloads += 1;
      const json = this.#files.get(offer.version);
      if (json === undefined) throw new Error(`no card list ${offer.version}`);
      return JSON.parse(json) as unknown;
    });
  }

  #call<T>(work: () => T): Promise<T> {
    return Promise.resolve().then(() => {
      if (!this.online) throw new Error("offline");
      return work();
    });
  }
}

/** A day of prices recorded for a printing. */
export type RecordedPrices = PriceDay & { readonly printingId: PrintingId };

/** Recorded prices held in memory; `unreachable` makes it fail like a server that is not answering. */
export class MemoryPriceHistory implements PriceHistory {
  readonly #recorded: readonly RecordedPrices[];
  readonly #values: readonly ValueDay[];
  unreachable = false;

  constructor(recorded: readonly RecordedPrices[] = [], values: readonly ValueDay[] = []) {
    this.#recorded = recorded;
    this.#values = values;
  }

  valueDays(): Promise<ValueDay[]> {
    if (this.unreachable) return Promise.reject(new VaultError("PRICE_HISTORY_NOT_REACHED"));
    return Promise.resolve([...this.#values].sort((a, b) => a.day.localeCompare(b.day)));
  }

  daysOf(id: PrintingId): Promise<PriceDay[]> {
    if (this.unreachable) return Promise.reject(new VaultError("PRICE_HISTORY_NOT_REACHED"));
    return Promise.resolve(
      this.#recorded
        .filter((one) => one.printingId === id)
        .map(({ day, prices }) => ({ day, prices }))
        .sort((a, b) => a.day.localeCompare(b.day)),
    );
  }
}
