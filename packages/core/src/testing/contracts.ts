import { CardPrinting, CatalogFile, VaultEvent } from "@mtg/protocol";
import type { OracleId, PrintingId, ValueDay } from "@mtg/protocol";
import { describe, expect, it } from "vitest";
import type {
  CardCatalog,
  CatalogCache,
  CatalogSource,
  DeviceCopy,
  EventStore,
  PriceHistory,
  SyncLog,
  SyncTransport,
} from "../ports.ts";
import { readCardQuery } from "../card-query.ts";
import { catalogFileOf } from "../fakes/fakes.ts";
import type { RecordedPrices } from "../fakes/fakes.ts";
import { fixtureCombos, fixturePrintings, fixtureRules, fixtureTexts } from "../fakes/fixtures.ts";

function copyAdded(n: number): VaultEvent {
  const id = (k: number) => `00000000-0000-4000-8000-${k.toString(16).padStart(12, "0")}`;
  return VaultEvent.parse({
    schemaVersion: 1,
    id: id(1000 + n),
    at: "2026-11-30T12:00:00.000Z",
    type: "copy.added",
    copyId: id(2000 + n),
    printingId: fixturePrintings[0]?.id,
    attributes: { finish: "nonfoil", condition: "NM", language: "en" },
    to: { kind: "unfiled" },
  });
}

const BINDER = "00000000-0000-4000-8000-00000000b001";
const pocket = (column: number) => ({
  kind: "binder",
  binderId: BINDER,
  page: 1,
  row: 1,
  column,
});

function binderCreated(): VaultEvent {
  return VaultEvent.parse({
    schemaVersion: 1,
    id: "00000000-0000-4000-8000-00000000e001",
    at: "2026-11-30T12:00:00.000Z",
    type: "binder.created",
    binderId: BINDER,
    name: "Rares",
  });
}

/** Moves copy `n` (from `copyAdded(n)`), as event number `k`. */
function copyMoved(k: number, n: number, from: unknown, to: unknown): VaultEvent {
  return VaultEvent.parse({
    schemaVersion: 1,
    id: `00000000-0000-4000-8000-${(0xe100 + k).toString(16).padStart(12, "0")}`,
    at: "2026-11-30T12:00:00.000Z",
    type: "copy.moved",
    copyId: `00000000-0000-4000-8000-${(2000 + n).toString(16).padStart(12, "0")}`,
    from,
    to,
  });
}

/** Rule 4 / A4: every EventStore implementation runs this suite. */
export function describeEventStoreContract(name: string, create: () => Promise<EventStore>): void {
  describe(`${name} (EventStore contract)`, () => {
    it("starts empty", async () => {
      const store = await create();
      expect(await store.readAll()).toEqual([]);
    });

    it("returns events in append order", async () => {
      const store = await create();
      await store.append([copyAdded(1), copyAdded(2)]);
      await store.append([copyAdded(3)]);
      expect(await store.readAll()).toEqual([copyAdded(1), copyAdded(2), copyAdded(3)]);
    });

    it("stores an event id once, however often it is appended (rule 11)", async () => {
      const store = await create();
      await store.append([copyAdded(1)]);
      await store.append([copyAdded(1), copyAdded(2)]);
      await store.append([copyAdded(2)]);
      expect(await store.readAll()).toEqual([copyAdded(1), copyAdded(2)]);
    });

    it("returns events that parse with the protocol schema (rule 6)", async () => {
      const store = await create();
      await store.append([copyAdded(1)]);
      for (const event of await store.readAll()) expect(VaultEvent.parse(event)).toEqual(event);
    });

    it("is not changed by mutating what it returned", async () => {
      const store = await create();
      await store.append([copyAdded(1)]);
      const [first] = await store.readAll();
      if (first) first.at = "1999-01-01T00:00:00.000Z";
      expect(await store.readAll()).toEqual([copyAdded(1)]);
    });
  });
}

/**
 * Rule 4 / A4: every CardCatalog implementation runs this suite over the
 * fixture printings (a card's first printing listed is its default).
 */
export function describeCardCatalogContract(
  name: string,
  create: (printings: readonly CardPrinting[]) => Promise<CardCatalog>,
): void {
  describe(`${name} (CardCatalog contract)`, () => {
    const [sol, boltAlpha, , boltM10] = fixturePrintings;
    if (!sol || !boltAlpha || !boltM10) throw new Error("fixture printings changed");

    it("finds any printing by id", async () => {
      const catalog = await create(fixturePrintings);
      expect(await catalog.getPrinting(sol.id)).toEqual(sol);
      expect(await catalog.getPrinting(boltM10.id)).toEqual(boltM10);
    });

    it("gives each printing its own prices, and a printing without any none", async () => {
      const catalog = await create(fixturePrintings);
      const krenko = fixturePrintings.find((p) => p.prices === undefined);
      expect((await catalog.printingsOf(boltAlpha.oracleId)).map((p) => p.prices)).toEqual([
        boltM10.prices,
        boltAlpha.prices,
      ]);
      expect(boltM10.prices).not.toEqual(boltAlpha.prices);
      expect(await catalog.getPrinting(krenko!.id)).not.toHaveProperty("prices");
    });

    it("returns undefined for an unknown id", async () => {
      const catalog = await create(fixturePrintings);
      expect(
        await catalog.getPrinting("ffffffff-ffff-4fff-bfff-ffffffffffff" as PrintingId),
      ).toBeUndefined();
    });

    it("searches names ignoring case, each card once as its default printing", async () => {
      const catalog = await create(fixturePrintings);
      expect(await catalog.searchByName("sOL r")).toEqual([sol]);
      expect(await catalog.searchByName("bolt")).toEqual([boltAlpha]);
      expect((await catalog.searchByName("zzz")).length).toBe(0);
    });

    it("lists names that start with the query before names that only contain it", async () => {
      const catalog = await create(fixturePrintings);
      expect((await catalog.searchByName("l")).map((p) => p.name)).toEqual([
        "Lightning Bolt",
        "Lurrus of the Dream-Den",
        "Counterspell",
        "Sol Ring",
      ]);
    });

    it("finds cards by a typed query, each once, the best name matches first", async () => {
      const catalog = await create(fixturePrintings);
      const names = async (text: string) =>
        (await catalog.search(readCardQuery(text))).map((p) => p.name);
      expect(await catalog.search(readCardQuery("ring sol"))).toEqual([sol]);
      expect(await names("l")).toEqual([
        "Lightning Bolt",
        "Lurrus of the Dream-Den",
        "Counterspell",
        "Sol Ring",
      ]);
      expect(await names("t:legendary id<=r")).toEqual([
        "Chandra, Torch of Defiance",
        "Krenko, Mob Boss",
      ]);
      expect(await names("o:goblin pow>=3")).toEqual(["Krenko, Mob Boss"]);
      expect(await names("zzz")).toEqual([]);
      expect(await names("  ")).toEqual([]);
    });

    it("shows a found card as its default printing, else the newest that matches", async () => {
      const catalog = await create(fixturePrintings);
      expect(await catalog.search(readCardQuery("bolt"))).toEqual([boltAlpha]);
      expect(await catalog.search(readCardQuery("bolt s:m10"))).toEqual([boltM10]);
      expect(await catalog.search(readCardQuery("bolt s:zzz"))).toEqual([]);
    });

    it("finds a card by its exact name, ignoring case, as its default printing", async () => {
      const catalog = await create(fixturePrintings);
      expect(await catalog.findByName(" lightning BOLT")).toEqual(boltAlpha);
      expect(await catalog.findByName("Lightning")).toBeUndefined();
    });

    it("finds the card a camera read a name off, a few characters wrong", async () => {
      const catalog = await create(fixturePrintings);
      expect(await catalog.findByNameRead("LIGHTNING BOLT")).toEqual(boltAlpha);
      expect(await catalog.findByNameRead("Lightnlng Bo1t")).toEqual(boltAlpha);
      expect(await catalog.findByNameRead("Krenko Mob Boss")).toMatchObject({
        name: "Krenko, Mob Boss",
      });
      expect(await catalog.findByNameRead("So1 Ring")).toEqual(sol);
      // Too far from any name, and a short word is never guessed at.
      expect(await catalog.findByNameRead("Lightning Helix")).toBeUndefined();
      expect(await catalog.findByNameRead("Sol")).toBeUndefined();
      expect(await catalog.findByNameRead(" ")).toBeUndefined();
    });

    it("knows each card's deck-building facts, by any of its printings", async () => {
      const catalog = await create(fixturePrintings);
      const bolt = fixtureRules.find((rules) => rules.oracleId === boltAlpha.oracleId);
      expect(await catalog.rulesOf(boltAlpha.id)).toEqual(bolt);
      expect(await catalog.rulesOf(boltM10.id)).toEqual(bolt);
      expect(
        await catalog.rulesOf("ffffffff-ffff-4fff-bfff-ffffffffffff" as PrintingId),
      ).toBeUndefined();
    });

    it("knows what a search asks about each card, by any of its printings", async () => {
      const catalog = await create(fixturePrintings);
      const bolt = fixtureTexts.get(boltAlpha.oracleId);
      expect(bolt).toBeDefined();
      expect(await catalog.textOf(boltAlpha.id)).toEqual(bolt);
      expect(await catalog.textOf(boltM10.id)).toEqual(bolt);
      expect(
        await catalog.textOf("ffffffff-ffff-4fff-bfff-ffffffffffff" as PrintingId),
      ).toBeUndefined();
    });

    it("says which two-card combos a set of cards holds, by id", async () => {
      const catalog = await create(fixturePrintings);
      const [ringAndBolt, krenkoAndCounter] = fixtureCombos;
      if (!ringAndBolt || !krenkoAndCounter) throw new Error("fixture combos changed");
      const all = [...ringAndBolt.cards, ...krenkoAndCounter.cards];
      expect(await catalog.combosAmong(all)).toEqual([ringAndBolt, krenkoAndCounter]);
      // Both cards, however often they are named; one of the two is no combo.
      expect(await catalog.combosAmong([...ringAndBolt.cards, ...ringAndBolt.cards])).toEqual([
        ringAndBolt,
      ]);
      expect(await catalog.combosAmong([ringAndBolt.cards[0], krenkoAndCounter.cards[1]])).toEqual(
        [],
      );
      expect(await catalog.combosAmong([])).toEqual([]);
    });

    it("returns fresh combos each time (rule 6)", async () => {
      const catalog = await create(fixturePrintings);
      const cards = fixtureCombos[0]!.cards;
      const [found] = (await catalog.combosAmong(cards)) ?? [];
      found?.results.push("changed");
      expect(await catalog.combosAmong(cards)).toEqual([fixtureCombos[0]]);
    });

    it("returns nothing for a blank query", async () => {
      const catalog = await create(fixturePrintings);
      expect(await catalog.searchByName("  ")).toEqual([]);
    });

    it("lists every printing of a card, newest first", async () => {
      const catalog = await create(fixturePrintings);
      expect(await catalog.printingsOf(boltAlpha.oracleId)).toEqual([boltM10, boltAlpha]);
      expect(await catalog.printingsOf("ffffffff-ffff-4fff-bfff-ffffffffffff" as OracleId)).toEqual(
        [],
      );
    });

    it("returns printings that parse with the protocol schema, and fresh objects each time (rule 6)", async () => {
      const catalog = await create(fixturePrintings);
      const [found] = await catalog.searchByName("sol");
      expect(CardPrinting.parse(found)).toEqual(found);
      if (found) found.name = "changed";
      expect((await catalog.getPrinting(sol.id))?.name).toBe("Sol Ring");
    });
  });
}

/** Rule 4 / A4: every SyncLog implementation (the stores that sync) runs this suite. */
export function describeSyncLogContract(
  name: string,
  create: () => Promise<EventStore & SyncLog>,
): void {
  describe(`${name} (SyncLog contract)`, () => {
    it("starts with nothing unpushed and no cursor", async () => {
      const log = await create();
      expect(await log.unpushed(10)).toEqual([]);
      expect(await log.countUnpushed()).toBe(0);
      expect(await log.cursor()).toBeNull();
    });

    it("lists local events as unpushed, oldest first, up to the limit", async () => {
      const log = await create();
      await log.append([copyAdded(1), copyAdded(2), copyAdded(3)]);
      expect(await log.unpushed(2)).toEqual([copyAdded(1), copyAdded(2)]);
      expect(await log.countUnpushed()).toBe(3);
    });

    it("forgets events once they are marked pushed", async () => {
      const log = await create();
      await log.append([copyAdded(1), copyAdded(2)]);
      await log.markPushed([copyAdded(1).id]);
      expect(await log.unpushed(10)).toEqual([copyAdded(2)]);
      expect(await log.readAll()).toEqual([copyAdded(1), copyAdded(2)]);
    });

    it("stores pulled events as already pushed, with the cursor", async () => {
      const log = await create();
      expect(await log.appendPulled([copyAdded(1), copyAdded(2)], "2")).toBe(2);
      expect(await log.readAll()).toEqual([copyAdded(1), copyAdded(2)]);
      expect(await log.unpushed(10)).toEqual([]);
      expect(await log.cursor()).toBe("2");
    });

    it("discards refused local events, never ones the server has", async () => {
      const log = await create();
      await log.appendPulled([copyAdded(1)], "1");
      await log.append([copyAdded(2), copyAdded(3)]);
      await log.discard([copyAdded(1).id, copyAdded(2).id]);
      expect(await log.readAll()).toEqual([copyAdded(1), copyAdded(3)]);
      expect(await log.unpushed(10)).toEqual([copyAdded(3)]);
      await log.discard([]);
      expect(await log.countUnpushed()).toBe(1);
    });

    it("counts only events new to this device, and settles a local event the server already has", async () => {
      const log = await create();
      await log.append([copyAdded(1)]);
      expect(await log.appendPulled([copyAdded(1), copyAdded(2)], "7")).toBe(1);
      expect(await log.readAll()).toEqual([copyAdded(1), copyAdded(2)]);
      expect(await log.countUnpushed()).toBe(0);
    });
  });
}

/**
 * Rule 4 / A4: every SyncTransport implementation runs this suite. `create`
 * returns transports for two different accounts on one empty server.
 */
export function describeSyncTransportContract(
  name: string,
  create: () => Promise<{ mine: SyncTransport; theirs: SyncTransport }>,
): void {
  describe(`${name} (SyncTransport contract)`, () => {
    it("pulls nothing from an empty account", async () => {
      const { mine } = await create();
      expect(await mine.pull(null, 10)).toEqual({ events: [], cursor: null });
    });

    it("pulls pushed events in push order, as valid events (rule 6)", async () => {
      const { mine } = await create();
      await mine.push([copyAdded(1), copyAdded(2)]);
      await mine.push([copyAdded(3)]);
      const { events } = await mine.pull(null, 10);
      expect(events).toEqual([copyAdded(1), copyAdded(2), copyAdded(3)]);
      for (const event of events) expect(VaultEvent.parse(event)).toEqual(event);
    });

    it("stores a pushed event once, however often it is pushed (rule 11)", async () => {
      const { mine } = await create();
      await mine.push([copyAdded(1)]);
      await mine.push([copyAdded(1), copyAdded(2)]);
      expect((await mine.pull(null, 10)).events).toEqual([copyAdded(1), copyAdded(2)]);
    });

    it("continues from a cursor and keeps it when nothing is new", async () => {
      const { mine } = await create();
      await mine.push([copyAdded(1), copyAdded(2), copyAdded(3)]);
      const first = await mine.pull(null, 2);
      expect(first.events).toEqual([copyAdded(1), copyAdded(2)]);
      const second = await mine.pull(first.cursor, 2);
      expect(second.events).toEqual([copyAdded(3)]);
      const third = await mine.pull(second.cursor, 2);
      expect(third).toEqual({ events: [], cursor: second.cursor });
    });

    it("refuses a move decided on a stale view and stores the rest (tracer 5b)", async () => {
      const { mine } = await create();
      expect(await mine.push([binderCreated(), copyAdded(1)])).toEqual([]);
      const unfiled = { kind: "unfiled" };
      // This device moved the card into pocket 1; another one already moved it to pocket 2.
      expect(await mine.push([copyMoved(1, 1, unfiled, pocket(2))])).toEqual([]);
      const refused = await mine.push([
        copyMoved(2, 1, unfiled, pocket(1)),
        copyAdded(2),
        copyMoved(3, 2, unfiled, pocket(2)),
      ]);
      expect(refused).toEqual([
        { id: copyMoved(2, 1, unfiled, pocket(1)).id, code: "COPY_NOT_THERE" },
        { id: copyMoved(3, 2, unfiled, pocket(2)).id, code: "POCKET_TAKEN" },
      ]);
      expect((await mine.pull(null, 10)).events).toEqual([
        binderCreated(),
        copyAdded(1),
        copyMoved(1, 1, unfiled, pocket(2)),
        copyAdded(2),
      ]);
    });

    it("checks each account against its own collection", async () => {
      const { mine, theirs } = await create();
      await mine.push([copyAdded(1)]);
      expect(await theirs.push([copyAdded(1)])).toEqual([]);
      expect(await mine.push([copyMoved(1, 1, { kind: "unfiled" }, pocket(1))])).toEqual([
        { id: copyMoved(1, 1, { kind: "unfiled" }, pocket(1)).id, code: "PLACE_UNKNOWN" },
      ]);
    });

    it("never shows one account's events to another", async () => {
      const { mine, theirs } = await create();
      await mine.push([copyAdded(1)]);
      expect((await theirs.pull(null, 10)).events).toEqual([]);
    });
  });
}

/**
 * Rule 4 / A4: every DeviceCopy implementation runs this suite. `create`
 * returns the store and a way to mark events as on the server (`settle`).
 */
export function describeDeviceCopyContract(
  name: string,
  create: () => Promise<{
    store: EventStore & DeviceCopy;
    settle: (events: VaultEvent[]) => Promise<void>;
  }>,
): void {
  describe(`${name} (DeviceCopy contract)`, () => {
    it("counts changes the server does not have yet", async () => {
      const { store, settle } = await create();
      expect(await store.pendingChanges()).toBe(0);
      await store.append([copyAdded(1), copyAdded(2)]);
      expect(await store.pendingChanges()).toBe(2);
      await settle([copyAdded(1)]);
      expect(await store.pendingChanges()).toBe(1);
    });

    it("erases the collection, and stays usable afterwards", async () => {
      const { store } = await create();
      await store.append([copyAdded(1), copyAdded(2)]);
      await store.erase();
      expect(await store.readAll()).toEqual([]);
      expect(await store.pendingChanges()).toBe(0);
      await store.append([copyAdded(3)]);
      expect(await store.readAll()).toEqual([copyAdded(3)]);
    });
  });
}

/** Rule 4 / A4: every CatalogCache implementation runs this suite. */
export function describeCatalogCacheContract(
  name: string,
  create: () => Promise<CatalogCache>,
): void {
  describe(`${name} (CatalogCache contract)`, () => {
    it("starts empty", async () => {
      expect(await (await create()).read()).toBeNull();
    });

    it("returns what was written, and the newest write", async () => {
      const cache = await create();
      await cache.write('{"version":"a"}');
      expect(await cache.read()).toBe('{"version":"a"}');
      await cache.write('{"version":"b"}');
      expect(await cache.read()).toBe('{"version":"b"}');
    });

    it("keeps a card list the size of the real one (about 11 MB)", async () => {
      const cache = await create();
      const big = "x".repeat(11_000_000);
      await cache.write(big);
      expect((await cache.read())?.length).toBe(big.length);
    });
  });
}

/**
 * Rule 4 / A4: every CatalogSource implementation runs this suite. `create`
 * returns a source and a way to publish a card list on its server.
 */
export function describeCatalogSourceContract(
  name: string,
  create: () => Promise<{ source: CatalogSource; publish: (file: CatalogFile) => Promise<void> }>,
): void {
  describe(`${name} (CatalogSource contract)`, () => {
    it("offers nothing before the first card list", async () => {
      const { source } = await create();
      expect(await source.current()).toBeNull();
    });

    it("offers the newest card list and downloads it as published", async () => {
      const { source, publish } = await create();
      await publish(catalogFileOf(fixturePrintings, "one"));
      await publish(catalogFileOf(fixturePrintings.slice(0, 1), "two"));
      const offer = await source.current();
      expect(offer?.version).toBe("two");
      expect(offer?.bytes).toBeGreaterThan(0);
      expect(CatalogFile.parse(await source.download(offer!))).toEqual(
        catalogFileOf(fixturePrintings.slice(0, 1), "two"),
      );
    });
  });
}

/** Rule 4: every PriceHistory implementation runs this suite; `create` starts it with these days recorded. */
export function describePriceHistoryContract(
  name: string,
  create: (
    recorded: readonly RecordedPrices[],
    values: readonly ValueDay[],
  ) => Promise<PriceHistory>,
): void {
  describe(`${name} (PriceHistory contract)`, () => {
    const [sol, bolt] = fixturePrintings;
    if (!sol || !bolt) throw new Error("fixture printings changed");
    const day = (printingId: PrintingId, on: string, euros: number): RecordedPrices => ({
      printingId,
      day: on,
      prices: [euros, null, null, euros + 10, null, null],
    });

    it("has no days for a printing nothing was recorded for", async () => {
      const history = await create([day(sol.id, "2026-12-01", 120)], []);
      expect(await history.daysOf(bolt.id)).toEqual([]);
    });

    it("gives a printing's own days, oldest first, whatever order they were recorded in", async () => {
      const history = await create(
        [
          day(sol.id, "2026-12-03", 150),
          day(bolt.id, "2026-12-02", 900),
          day(sol.id, "2026-12-01", 120),
        ],
        [],
      );
      expect(await history.daysOf(sol.id)).toEqual([
        { day: "2026-12-01", prices: [120, null, null, 130, null, null] },
        { day: "2026-12-03", prices: [150, null, null, 160, null, null] },
      ]);
    });

    it("gives the collection's worth day by day, oldest first, and none before any was recorded", async () => {
      expect(await (await create([], [])).valueDays()).toEqual([]);
      const worth = (on: string, euros: number): ValueDay => ({
        day: on,
        cardmarket: { amount: euros, unpriced: 1 },
        tcgplayer: { amount: euros + 25, unpriced: 2 },
      });
      const days = [worth("2026-12-03", 900), worth("2026-12-01", 700)];
      const history = await create([], days);
      expect(await history.valueDays()).toEqual([days[1], days[0]]);
    });
  });
}
