import { VaultEvent } from "@mtg/protocol";
import type { CardPrinting, PrintingId } from "@mtg/protocol";
import type { CardCatalog, Clock, EventStore, IdGenerator } from "../ports.ts";

export class InMemoryEventStore implements EventStore {
  readonly #events: VaultEvent[] = [];

  append(events: readonly VaultEvent[]): Promise<void> {
    for (const event of events) {
      if (!this.#events.some((stored) => stored.id === event.id))
        this.#events.push(VaultEvent.parse(event));
    }
    return Promise.resolve();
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
