import { Vault, isVaultError } from "@mtg/core";
import {
  FixtureCatalog,
  InMemoryEventStore,
  ManualClock,
  SequentialIds,
  fixturePrintings,
} from "@mtg/core/fakes";
import { NO_DETAILS, PrintingId } from "@mtg/protocol";
import type { CopyAttributes, Location } from "@mtg/protocol";
import { describe, expect, it } from "vitest";
import { countIdentical, exportCopies } from "./rows.ts";

const [sol, boltLea, , boltM10, krenko] = fixturePrintings as [
  (typeof fixturePrintings)[number],
  (typeof fixturePrintings)[number],
  (typeof fixturePrintings)[number],
  (typeof fixturePrintings)[number],
  (typeof fixturePrintings)[number],
];
const nm: CopyAttributes = { finish: "nonfoil", condition: "NM", language: "en" };
const place = (location: Location) => location.kind;

async function vaultWith() {
  const catalog = new FixtureCatalog(fixturePrintings);
  const vault = await Vault.open({
    store: new InMemoryEventStore(),
    catalog,
    clock: new ManualClock(),
    ids: new SequentialIds(),
  });
  return { vault, catalog };
}

describe("exportCopies", () => {
  it("gives every owned copy its card data and place, sorted by name, set and number", async () => {
    const { vault, catalog } = await vaultWith();
    await vault.addCopy({ printingId: krenko.id, attributes: nm });
    await vault.addCopy({ printingId: boltM10.id, attributes: { ...nm, finish: "foil" } });
    await vault.addCopy({ printingId: boltLea.id, attributes: nm, to: { kind: "from-trade" } });
    await vault.addCopy({ printingId: sol.id, attributes: { ...nm, language: "ja" } });

    const rows = await exportCopies(vault.copies(), catalog, place);

    expect(rows).toEqual([
      {
        printingId: krenko.id,
        name: "Krenko, Mob Boss",
        set: "fdn",
        collectorNumber: "204",
        attributes: nm,
        details: NO_DETAILS,
        place: "unfiled",
      },
      expect.objectContaining({ printingId: boltLea.id, set: "lea", place: "from-trade" }),
      expect.objectContaining({ printingId: boltM10.id, attributes: { ...nm, finish: "foil" } }),
      expect.objectContaining({ name: "Sol Ring", attributes: { ...nm, language: "ja" } }),
    ]);
  });

  it("leaves out copies that left the collection", async () => {
    const { vault, catalog } = await vaultWith();
    const sold = await vault.addCopy({ printingId: sol.id, attributes: nm });
    await vault.addCopy({ printingId: krenko.id, attributes: nm });
    await vault.removeCopy(sold, { kind: "lost-or-damaged" });

    const rows = await exportCopies(vault.copies(), catalog, place);

    expect(rows.map((row) => row.name)).toEqual(["Krenko, Mob Boss"]);
  });

  it("orders collector numbers as numbers, then by place", async () => {
    const printings = [
      {
        ...sol,
        id: PrintingId.parse("00000000-0000-4000-8000-000000000001"),
        collectorNumber: "10",
      },
      {
        ...sol,
        id: PrintingId.parse("00000000-0000-4000-8000-000000000002"),
        collectorNumber: "9",
      },
    ];
    const catalog = new FixtureCatalog(printings);
    const vault = await Vault.open({
      store: new InMemoryEventStore(),
      catalog,
      clock: new ManualClock(),
      ids: new SequentialIds(),
    });
    await vault.addCopy({ printingId: printings[0]!.id, attributes: nm });
    await vault.addCopy({
      printingId: printings[1]!.id,
      attributes: nm,
      to: { kind: "from-trade" },
    });
    await vault.addCopy({ printingId: printings[1]!.id, attributes: nm });

    const rows = await exportCopies(vault.copies(), catalog, place);

    expect(rows.map((row) => `${row.collectorNumber} ${row.place}`)).toEqual([
      "9 from-trade",
      "9 unfiled",
      "10 unfiled",
    ]);
  });

  it("refuses with PRINTING_UNKNOWN when the card list lacks a copy's printing", async () => {
    const { vault } = await vaultWith();
    await vault.addCopy({ printingId: sol.id, attributes: nm });

    await expect(
      exportCopies(vault.copies(), new FixtureCatalog([krenko]), place),
    ).rejects.toSatisfy((e: unknown) => isVaultError(e, "PRINTING_UNKNOWN"));
  });
});

describe("countIdentical", () => {
  it("counts copies of the same printing, attributes and details as one row", async () => {
    const { vault, catalog } = await vaultWith();
    await vault.addCopy({ printingId: sol.id, attributes: nm });
    await vault.addCopy({ printingId: sol.id, attributes: nm, to: { kind: "from-trade" } });
    await vault.addCopy({ printingId: sol.id, attributes: { ...nm, finish: "foil" } });
    await vault.addCopy({ printingId: sol.id, attributes: { ...nm, condition: "LP" } });
    await vault.addCopy({ printingId: sol.id, attributes: { ...nm, language: "de" } });
    const signed = await vault.addCopy({ printingId: sol.id, attributes: nm });
    await vault.editCopy(signed, { signed: true });

    const counted = countIdentical(await exportCopies(vault.copies(), catalog, place));

    expect(counted.map(({ count, copy }) => [count, copy.attributes])).toEqual([
      [2, nm],
      [1, { ...nm, finish: "foil" }],
      [1, { ...nm, condition: "LP" }],
      [1, { ...nm, language: "de" }],
      [1, nm],
    ]);
    expect(counted.at(-1)?.copy.details.signed).toBe(true);
  });
});
