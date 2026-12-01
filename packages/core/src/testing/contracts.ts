import { VaultEvent } from "@mtg/protocol";
import type { CardPrinting, PrintingId } from "@mtg/protocol";
import { describe, expect, it } from "vitest";
import type { CardCatalog, EventStore } from "../ports.ts";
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
