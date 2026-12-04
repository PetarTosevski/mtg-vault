import { CopyId, VaultEvent } from "@mtg/protocol";
import type { PrintingId } from "@mtg/protocol";
import { describe, expect, it } from "vitest";
import { applyEvent, emptyCollection, replay } from "./collection.ts";
import { Vault, isVaultError } from "./index.ts";
import {
  FixtureCatalog,
  InMemoryEventStore,
  ManualClock,
  SequentialIds,
  fixturePrintings,
} from "./testing/index.ts";

const nm = { finish: "nonfoil", condition: "NM", language: "en" } as const;
const sol = fixturePrintings[0]!;

async function setup() {
  const store = new InMemoryEventStore();
  const deps = {
    store,
    catalog: new FixtureCatalog(fixturePrintings),
    clock: new ManualClock(),
    ids: new SequentialIds(),
  };
  return { store, deps, vault: await Vault.open(deps) };
}

describe("Vault.addCopy", () => {
  it("puts a new copy in Unfiled by default", async () => {
    const { vault } = await setup();
    const copyId = await vault.addCopy({ printingId: sol.id, attributes: nm });
    expect(vault.whereIs(copyId)).toEqual({ kind: "unfiled" });
    expect(vault.copiesAt({ kind: "unfiled" }).map((copy) => copy.printingId)).toEqual([sol.id]);
  });

  it("records one schema-valid event per copy (Q4)", async () => {
    const { vault, store } = await setup();
    await vault.addCopy({ printingId: sol.id, attributes: nm });
    await vault.addCopy({ printingId: sol.id, attributes: { ...nm, finish: "foil" } });
    const events = await store.readAll();
    expect(events).toHaveLength(2);
    for (const event of events) expect(VaultEvent.parse(event)).toEqual(event);
    expect(events[0]).toMatchObject({
      type: "copy.added",
      at: "2026-11-30T12:00:00.000Z",
      to: { kind: "unfiled" },
    });
  });

  it("rejects a printing the catalog does not know, and stores nothing", async () => {
    const { vault, store } = await setup();
    const unknown = "ffffffff-ffff-4fff-bfff-ffffffffffff" as PrintingId;
    await expect(vault.addCopy({ printingId: unknown, attributes: nm })).rejects.toSatisfy((e) =>
      isVaultError(e, "PRINTING_UNKNOWN"),
    );
    expect(await store.readAll()).toEqual([]);
  });

  it("survives reopening from the store", async () => {
    const { vault, deps } = await setup();
    const copyId = await vault.addCopy({ printingId: sol.id, attributes: nm });
    const reopened = await Vault.open(deps);
    expect(reopened.whereIs(copyId)).toEqual({ kind: "unfiled" });
    expect(reopened.copiesAt({ kind: "unfiled" })).toHaveLength(1);
  });
});

describe("whereIs", () => {
  it("throws COPY_NOT_FOUND for an unknown copy", async () => {
    const { vault } = await setup();
    expect(() => vault.whereIs(CopyId.parse("ffffffff-ffff-4fff-bfff-ffffffffffff"))).toThrow(
      expect.objectContaining({ code: "COPY_NOT_FOUND" }),
    );
  });
});

describe("applyEvent", () => {
  const event = VaultEvent.parse({
    schemaVersion: 1,
    id: "00000000-0000-4000-8000-0000000000a1",
    at: "2026-11-30T12:00:00.000Z",
    type: "copy.added",
    copyId: "00000000-0000-4000-8000-0000000000b1",
    printingId: sol.id,
    attributes: nm,
    to: { kind: "unfiled" },
  });

  it("applying the same event twice keeps one copy (rule 11)", () => {
    const once = applyEvent(emptyCollection, event);
    expect(applyEvent(once, event)).toBe(once);
    expect(replay([event, event, event]).state.copies.size).toBe(1);
  });

  it("a second event adding an existing copy is rejected (D5)", () => {
    const once = applyEvent(emptyCollection, event);
    const duplicate = {
      ...event,
      id: VaultEvent.parse({ ...event, id: "00000000-0000-4000-8000-0000000000a2" }).id,
    };
    expect(() => applyEvent(once, duplicate)).toThrow(
      expect.objectContaining({ code: "COPY_ALREADY_EXISTS" }),
    );
  });
});

describe("Vault.refresh", () => {
  it("picks up events another writer appended to the same store", async () => {
    const { deps, vault } = await setup();
    const other = await Vault.open({ ...deps, ids: new SequentialIds(100) });
    await other.addCopy({ printingId: sol.id, attributes: nm });
    expect(vault.copiesAt({ kind: "unfiled" })).toHaveLength(0);
    await vault.refresh();
    expect(vault.copiesAt({ kind: "unfiled" })).toHaveLength(1);
  });

  it("never loses a local write that races a refresh", async () => {
    const { vault } = await setup();
    const adding = vault.addCopy({ printingId: sol.id, attributes: nm });
    const refreshing = vault.refresh();
    await Promise.all([adding, refreshing]);
    expect(vault.copiesAt({ kind: "unfiled" })).toHaveLength(1);
  });

  it("keeps working after a failed command", async () => {
    const { vault } = await setup();
    const unknown = "ffffffff-ffff-4fff-bfff-ffffffffffff" as PrintingId;
    await expect(vault.addCopy({ printingId: unknown, attributes: nm })).rejects.toSatisfy((e) =>
      isVaultError(e, "PRINTING_UNKNOWN"),
    );
    await vault.addCopy({ printingId: sol.id, attributes: nm });
    expect(vault.copiesAt({ kind: "unfiled" })).toHaveLength(1);
  });
});
