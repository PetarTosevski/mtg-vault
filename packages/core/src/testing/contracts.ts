import { VaultEvent } from "@mtg/protocol";
import type { CardPrinting, PrintingId } from "@mtg/protocol";
import { describe, expect, it } from "vitest";
import type { CardCatalog, DeviceCopy, EventStore, SyncLog, SyncTransport } from "../ports.ts";
import { fixturePrintings } from "../fakes/fixtures.ts";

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

/** Rule 4 / A4: every CardCatalog implementation runs this suite over the fixture printings. */
export function describeCardCatalogContract(
  name: string,
  create: (printings: readonly CardPrinting[]) => Promise<CardCatalog>,
): void {
  describe(`${name} (CardCatalog contract)`, () => {
    const [sol] = fixturePrintings;
    if (!sol) throw new Error("fixture printings are empty");

    it("finds a printing by id", async () => {
      const catalog = await create(fixturePrintings);
      expect(await catalog.getPrinting(sol.id)).toEqual(sol);
    });

    it("returns undefined for an unknown id", async () => {
      const catalog = await create(fixturePrintings);
      expect(
        await catalog.getPrinting("ffffffff-ffff-4fff-bfff-ffffffffffff" as PrintingId),
      ).toBeUndefined();
    });

    it("searches names ignoring case", async () => {
      const catalog = await create(fixturePrintings);
      expect((await catalog.searchByName("sOL r")).map((p) => p.name)).toEqual(["Sol Ring"]);
      expect((await catalog.searchByName("zzz")).length).toBe(0);
    });

    it("returns nothing for a blank query", async () => {
      const catalog = await create(fixturePrintings);
      expect(await catalog.searchByName("  ")).toEqual([]);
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
