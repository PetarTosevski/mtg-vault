import { CopyId, EventId, NO_DETAILS, PrintingId, VaultEvent } from "@mtg/protocol";
import type { CopyChanges, CopyEdited, Location } from "@mtg/protocol";
import { describe, expect, it } from "vitest";
import { collectionOf, footprint } from "./checking.ts";
import { replay } from "./collection.ts";
import { Vault, isVaultError } from "./index.ts";
import type { VaultErrorCode } from "./index.ts";
import {
  FixtureCatalog,
  InMemoryEventStore,
  ManualClock,
  SequentialIds,
  fixturePrintings,
} from "./testing/index.ts";

const nm = { finish: "nonfoil", condition: "NM", language: "en" } as const;
const [sol, boltLea, counterspell, boltM10] = fixturePrintings as [
  (typeof fixturePrintings)[number],
  (typeof fixturePrintings)[number],
  (typeof fixturePrintings)[number],
  (typeof fixturePrintings)[number],
];

async function setup() {
  const store = new InMemoryEventStore();
  const deps = {
    store,
    catalog: new FixtureCatalog(fixturePrintings),
    clock: new ManualClock(),
    ids: new SequentialIds(),
  };
  const vault = await Vault.open(deps);
  return { store, vault, deps };
}

const code = (expected: VaultErrorCode) => (error: unknown) => isVaultError(error, expected);

async function lastEdit(store: InMemoryEventStore): Promise<CopyEdited> {
  const event = VaultEvent.parse((await store.readAll()).at(-1));
  if (event.type !== "copy.edited") throw new Error(`expected copy.edited, got ${event.type}`);
  return event;
}

describe("a copy's details (tracer C1)", () => {
  it("starts with no details, and an edit records only what changed", async () => {
    const { store, vault } = await setup();
    const copy = await vault.addCopy({ printingId: sol.id, attributes: nm });
    expect(vault.copy(copy)?.details).toEqual(NO_DETAILS);

    await vault.editCopy(copy, {
      condition: "LP",
      finish: "nonfoil",
      purchasePrice: { amount: 1250, currency: "EUR" },
      purchaseDate: "2026-12-01",
      signed: true,
      altered: false,
      grading: { company: "PSA", grade: 9.5 },
      note: "From the prerelease",
    });

    expect((await lastEdit(store)).changes).toEqual({
      condition: "LP",
      purchasePrice: { amount: 1250, currency: "EUR" },
      purchaseDate: "2026-12-01",
      signed: true,
      grading: { company: "PSA", grade: 9.5 },
      note: "From the prerelease",
    });
    expect(vault.copy(copy)).toMatchObject({
      attributes: { ...nm, condition: "LP" },
      details: {
        purchasePrice: { amount: 1250, currency: "EUR" },
        purchaseDate: "2026-12-01",
        signed: true,
        altered: false,
        misprint: false,
        grading: { company: "PSA", grade: 9.5 },
        note: "From the prerelease",
      },
    });
  });

  it("clears a price, grading or note with null and keeps the rest", async () => {
    const { vault } = await setup();
    const copy = await vault.addCopy({ printingId: sol.id, attributes: nm });
    await vault.editCopy(copy, {
      purchasePrice: { amount: 300, currency: "EUR" },
      misprint: true,
      note: "Off-centre",
    });
    await vault.editCopy(copy, { purchasePrice: null, note: null });
    expect(vault.copy(copy)?.details).toEqual({ ...NO_DETAILS, misprint: true });
  });

  it("writes nothing when nothing changed", async () => {
    const { store, vault } = await setup();
    const copy = await vault.addCopy({ printingId: sol.id, attributes: nm });
    const before = (await store.readAll()).length;
    await vault.editCopy(copy, { condition: "NM", signed: false, note: null });
    expect(await store.readAll()).toHaveLength(before);
  });

  it("keeps the old events as they were, so the log replays to the edited copy", async () => {
    const { store, vault, deps } = await setup();
    const copy = await vault.addCopy({ printingId: sol.id, attributes: nm });
    await vault.editCopy(copy, { language: "ja" });
    const [added] = await store.readAll();
    expect(added).toMatchObject({ type: "copy.added", attributes: nm });
    const reopened = await Vault.open(deps);
    expect(reopened.copy(copy)?.attributes.language).toBe("ja");
  });

  it("changes the printing to another printing of the same card", async () => {
    const { vault } = await setup();
    const copy = await vault.addCopy({ printingId: boltLea.id, attributes: nm });
    await vault.editCopy(copy, { printingId: boltM10.id, finish: "foil" });
    expect(vault.copy(copy)).toMatchObject({
      printingId: boltM10.id,
      attributes: { finish: "foil" },
    });
  });

  it("refuses a printing of another card, or one the card list does not know", async () => {
    const { vault } = await setup();
    const copy = await vault.addCopy({ printingId: boltLea.id, attributes: nm });
    await expect(vault.editCopy(copy, { printingId: counterspell.id })).rejects.toSatisfy(
      code("PRINTING_NOT_SAME_CARD"),
    );
    const unknown = PrintingId.parse("00000000-0000-4000-8000-0000000000ff");
    await expect(vault.editCopy(copy, { printingId: unknown })).rejects.toSatisfy(
      code("PRINTING_UNKNOWN"),
    );
    expect(vault.copy(copy)?.printingId).toBe(boltLea.id);
  });

  it("refuses to edit a copy that is not there or left the collection", async () => {
    const { vault } = await setup();
    const copy = await vault.addCopy({ printingId: sol.id, attributes: nm });
    await vault.removeCopy(copy, { kind: "lost-or-damaged" });
    await expect(vault.editCopy(copy, { condition: "DMG" })).rejects.toSatisfy(code("COPY_GONE"));
    const unknown = CopyId.parse("00000000-0000-4000-8000-0000000000ff");
    await expect(vault.editCopy(unknown, { condition: "DMG" })).rejects.toSatisfy(
      code("COPY_NOT_FOUND"),
    );
  });

  it("is idempotent, and edits from two devices of different fields both count", async () => {
    const { store, vault } = await setup();
    const copy = await vault.addCopy({ printingId: sol.id, attributes: nm });
    const at = "2026-12-15T12:00:00.000Z";
    const edit = (n: number, changes: CopyChanges): VaultEvent => ({
      schemaVersion: 1,
      id: EventId.parse(`00000000-0000-4000-8000-00000000010${n}`),
      at,
      type: "copy.edited",
      copyId: copy,
      changes,
    });
    const phone = edit(1, { condition: "LP", note: "phone" });
    const laptop = edit(2, { signed: true, note: "laptop" });
    const { state, skipped } = replay([...(await store.readAll()), phone, laptop, phone]);
    expect(skipped).toEqual([]);
    expect(state.copies.get(copy)).toMatchObject({
      attributes: { condition: "LP" },
      details: { signed: true, note: "laptop" },
    });
  });

  it("is checked from the copy's own row, as the server checks it", async () => {
    const { store, vault } = await setup();
    const binder = await vault.createBinder("Rares");
    const pocket: Location = { kind: "binder", binderId: binder, page: 1, row: 1, column: 1 };
    const copy = await vault.addCopy({ printingId: sol.id, attributes: nm, to: pocket });
    await vault.editCopy(copy, { condition: "MP" });
    const log = await store.readAll();
    const edited = log.at(-1)!;
    const need = footprint([edited]);
    expect([...need.copies]).toEqual([copy]);

    const before = replay(log.slice(0, -1)).state;
    const rows = collectionOf({
      wishes: [],
      copies: [...before.copies.values()].filter((c) => need.copies.has(c.id)),
      binders: [],
      boxes: [],
      decks: [],
    });
    const { state, skipped } = replay([edited], rows);
    expect(skipped).toEqual([]);
    expect(state.copies.get(copy)?.attributes.condition).toBe("MP");
    expect(state.pockets.size).toBe(1);
  });

  it("is refused for a copy another device took out first", async () => {
    const { store, vault } = await setup();
    const copy = await vault.addCopy({ printingId: sol.id, attributes: nm });
    await vault.editCopy(copy, { condition: "HP" });
    const log = await store.readAll();
    const removal: VaultEvent = {
      schemaVersion: 1,
      id: EventId.parse("00000000-0000-4000-8000-000000000200"),
      at: "2026-12-15T12:00:00.000Z",
      type: "copy.removed",
      copyId: copy,
      from: { kind: "unfiled" },
      removal: { kind: "mistake" },
    };
    const { skipped } = replay([log[0]!, removal, log[1]!]);
    expect(skipped.map((s) => s.code)).toEqual(["COPY_GONE"]);
  });
});
