import { VaultEvent } from "@mtg/protocol";
import type { CardPrinting, EventId, PrintingId } from "@mtg/protocol";
import { emptyCollection, replay } from "../collection.ts";
import type { CollectionState } from "../collection.ts";
import type {
  CardCatalog,
  Clock,
  DeviceCopy,
  EventStore,
  IdGenerator,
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

export class FixtureCatalog implements CardCatalog {
  readonly #printings: readonly CardPrinting[];

  constructor(printings: readonly CardPrinting[]) {
    this.#printings = printings;
  }

  getPrinting(id: PrintingId): Promise<CardPrinting | undefined> {
    return Promise.resolve(this.#printings.find((printing) => printing.id === id));
  }

  searchByName(query: string): Promise<CardPrinting[]> {
    const needle = query.trim().toLowerCase();
    if (needle === "") return Promise.resolve([]);
    return Promise.resolve(
      this.#printings.filter((printing) => printing.name.toLowerCase().includes(needle)),
    );
  }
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
