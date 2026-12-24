import { Vault } from "@mtg/core";
import {
  FixtureCatalog,
  InMemoryEventStore,
  ManualClock,
  SequentialIds,
  fixturePrintings,
} from "@mtg/core/testing";
import type { DeckPart, Location, PrintingId } from "@mtg/protocol";
import { describe, expect, it } from "vitest";
import { matchRows, newInCollection, newInDeck, readImport } from "./index.ts";

const [sol, boltLea, , boltM10] = fixturePrintings;
const nm = { finish: "nonfoil", condition: "NM", language: "en" } as const;
const unfiled: Location = { kind: "unfiled" };
const catalog = new FixtureCatalog(fixturePrintings);
const oracleOf = (id: PrintingId) => fixturePrintings.find((p) => p.id === id)?.oracleId;
const match = (text: string) => matchRows(readImport(text).rows, catalog);
const openVault = () =>
  Vault.open({
    store: new InMemoryEventStore(),
    catalog,
    clock: new ManualClock(),
    ids: new SequentialIds(),
  });

describe("matching lines to cards (tracer I2)", () => {
  it("finds the printing a line names, or the card's default printing", async () => {
    const { matched, unmatched } = await match(
      "1 Lightning Bolt (M10) 146\n1 lightning bolt\n1 Lightning Bolt (LEA)",
    );
    expect(unmatched).toEqual([]);
    expect(matched.map((m) => [m.printing.id, m.exact])).toEqual([
      [boltM10!.id, true],
      [boltLea!.id, false],
      [boltLea!.id, true],
    ]);
  });

  it("keeps unknown cards and printings for review, with what they most likely are", async () => {
    const { matched, unmatched } = await match("1 Lightning Blot\n1 Sol Ring (LEA) 270\n1 Zzz");
    expect(matched).toEqual([]);
    expect(unmatched.map((u) => [u.why, u.guesses.map((g) => g.id)])).toEqual([
      ["card-unknown", [boltLea!.id]],
      ["printing-unknown", [sol!.id]],
      ["card-unknown", []],
    ]);
  });
});

describe("importing the same thing again (mtg-i1y.86)", () => {
  it("adds only the cards of a collection file the vault lacks, wherever its own are", async () => {
    const vault = await openVault();
    const box = await vault.createBox("Bulk", []);
    const add = (id: PrintingId, to: Location, finish: "nonfoil" | "foil" = "nonfoil") =>
      vault.addCopy({ printingId: id, attributes: { ...nm, finish }, to });
    await add(boltM10!.id, unfiled);
    await add(boltM10!.id, { kind: "box", boxId: box, sectionId: null });
    await add(boltM10!.id, unfiled, "foil");
    await add(boltLea!.id, unfiled);
    const counts = async (text: string) =>
      newInCollection((await match(text)).matched, vault.copies(), oracleOf).map((a) => a.count);
    expect(await counts("4 Lightning Bolt (M10) 146")).toEqual([2]);
    expect(await counts("1 Lightning Bolt (M10) 146\n1 Lightning Bolt (M10) 146")).toEqual([0, 0]);
    expect(await counts("1 Lightning Bolt (M10) 146 *F*\n1 Sol Ring")).toEqual([0, 1]);
    // Three plain Bolts here: the line that names a printing gets its own two first.
    expect(await counts("2 Lightning Bolt\n2 Lightning Bolt (M10) 146")).toEqual([1, 0]);
  });

  it("adds only the cards a deck lacks, by card and part", async () => {
    const vault = await openVault();
    const list = await vault.createDeck("Burn", "modern", "list");
    await vault.listCard(list, boltLea!.id);
    await vault.listCard(list, sol!.id, "side");
    const built = await vault.createDeck("Real", "modern");
    await vault.addCopy({
      printingId: boltM10!.id,
      attributes: nm,
      to: { kind: "deck", deckId: built, part: "main" },
    });
    const { matched } = await match("Deck\n3 Lightning Bolt (LEA) 161\n1 Sol Ring");
    const counts = (n: number) =>
      newInDeck(
        matched,
        vault.decks()[n]!,
        vault.copies(),
        oracleOf,
        ({ row }) => row.part as DeckPart,
      ).map((a) => a.count);
    expect(counts(0)).toEqual([2, 1]);
    expect(counts(1)).toEqual([2, 1]);
  });
});
