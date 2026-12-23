import { VaultEvent } from "@mtg/protocol";
import type { CopyId, DeckId, Location, PrintingId } from "@mtg/protocol";
import { describe, expect, it } from "vitest";
import { NO_CHOICES, Vault, choosePull, fillList, isVaultError, pullList } from "./index.ts";
import type { PullChoices } from "./index.ts";
import {
  FixtureCatalog,
  InMemoryEventStore,
  ManualClock,
  SequentialIds,
  fixturePrintings,
} from "./testing/index.ts";

const [, bolt, , bolt2, krenko] = fixturePrintings;
const nm = { finish: "nonfoil", condition: "NM", language: "en" } as const;
const unfiled: Location = { kind: "unfiled" };
const code = (expected: string) => (error: unknown) =>
  isVaultError(error) && error.code === expected;
const oracleOf = (id: PrintingId) => fixturePrintings.find((p) => p.id === id)?.oracleId;

/** A list deck "Burn" that lists `bolts` Lightning Bolts, a box and a binder. */
async function setup(bolts: number) {
  const store = new InMemoryEventStore();
  const vault = await Vault.open({
    store,
    catalog: new FixtureCatalog(fixturePrintings),
    clock: new ManualClock(),
    ids: new SequentialIds(),
  });
  const deckId = await vault.createDeck("Burn", "commander", "list");
  for (let n = 0; n < bolts; n++) await vault.listCard(deckId, bolt!.id);
  const boxId = await vault.createBox("Bulk", []);
  const binderId = await vault.createBinder("Rares");
  const places = {
    unfiled,
    trade: { kind: "from-trade" },
    box: { kind: "box", boxId, sectionId: null },
    pocket: (page: number, column = 1): Location => ({
      kind: "binder",
      binderId,
      page,
      row: 1,
      column,
    }),
    deck: (id: DeckId = deckId): Location => ({ kind: "deck", deckId: id, part: "main" }),
  } as const;
  const add = (to: Location, printing = bolt!) =>
    vault.addCopy({ printingId: printing.id, attributes: nm, to });
  const lines = (choices?: PullChoices) => {
    const deck = vault.decks().find((d) => d.id === deckId)!;
    const filled = fillList(deck, vault.copies(), oracleOf);
    return pullList(deck, filled, vault.copies(), oracleOf, choices);
  };
  const ids = (copies: readonly { id: CopyId }[] | undefined) => copies?.map((copy) => copy.id);
  const first = (choices?: PullChoices) => {
    const line = lines(choices)[0];
    return { picks: ids(line?.picks), options: ids(line?.options) };
  };
  return { store, vault, deckId, places, add, lines, first };
}

describe("the pull list (tracer 8d)", () => {
  it("picks from Unfiled, then From Trade, boxes and binders page by page, any printing", async () => {
    const { places, add, first } = await setup(4);
    const page3 = await add(places.pocket(3));
    const page1b = await add(places.pocket(1, 2));
    const page1a = await add(places.pocket(1, 1));
    const box = await add(places.box);
    const trade = await add(places.trade, bolt2);
    const loose = await add(unfiled);
    expect(first()).toEqual({ picks: [loose, trade, box, page1a], options: [page1b, page3] });
  });

  it("offers a copy in another deck but never picks it by itself", async () => {
    const { vault, places, add, first } = await setup(2);
    const azula = await vault.createDeck("Azula", "modern");
    const taken = await add(places.deck(azula));
    expect(first()).toEqual({ picks: [], options: [taken] });
    const loose = await add(unfiled);
    expect(first()).toEqual({ picks: [loose], options: [taken] });
    expect(first(choosePull(NO_CHOICES, "main", taken, loose)).picks).toEqual([taken, loose]);
  });

  it("uses the copy the user picks instead, and lets them change back", async () => {
    const { places, add, first } = await setup(1);
    const loose = await add(unfiled);
    const pocket = await add(places.pocket(1));
    const changed = choosePull(NO_CHOICES, "main", pocket, loose);
    expect(first(changed)).toEqual({ picks: [pocket], options: [loose] });
    expect(first(choosePull(changed, "main", loose, pocket)).picks).toEqual([loose]);
  });

  it("falls back to its own order when the copy picked by hand leaves the collection", async () => {
    const { vault, places, add, first } = await setup(1);
    const loose = await add(unfiled);
    const pocket = await add(places.pocket(1));
    const changed = choosePull(NO_CHOICES, "main", pocket, loose);
    await vault.removeCopy(pocket, { kind: "lost-or-damaged" });
    expect(first(changed)).toEqual({ picks: [loose], options: [] });
  });

  it("never gives one copy to two lines, and keeps a copy picked by hand for its line", async () => {
    const { vault, deckId, add, lines } = await setup(0);
    await vault.listCard(deckId, krenko!.id);
    await vault.listCard(deckId, krenko!.id, "commander");
    const a = await add(unfiled, krenko);
    const picks = (choices?: PullChoices) =>
      lines(choices).map((line) => line.picks.map((copy) => copy.id));
    expect(picks()).toEqual([[a], []]);
    const b = await add(unfiled, krenko);
    expect(picks()).toEqual([[a], [b]]);
    expect(picks(choosePull(NO_CHOICES, "commander", a, b))).toEqual([[b], [a]]);
  });

  it("asks only for what is missing", async () => {
    const { places, add, first } = await setup(2);
    await add(places.deck());
    const loose = await add(unfiled);
    const spare = await add(unfiled);
    expect(first()).toEqual({ picks: [loose], options: [spare] });
  });
});

describe("pulling copies into a deck (tracer 8d)", () => {
  it("moves each copy with its own event, and confirming twice does nothing more", async () => {
    const { store, vault, deckId, places, add, first } = await setup(2);
    const a = await add(unfiled);
    const b = await add(places.pocket(1));
    const before = (await store.readAll()).length;
    const pulls = [a, b].map((copyId) => ({ copyId, part: "main" as const }));
    await Promise.all([vault.pullInto(deckId, pulls), vault.pullInto(deckId, pulls)]);
    expect(vault.copiesAt(places.deck()).map((copy) => copy.id)).toEqual([a, b]);
    expect(first()).toEqual({ picks: [], options: [] });
    const events = (await store.readAll()).slice(before);
    expect(events.map((event) => VaultEvent.parse(event).type)).toEqual([
      "copy.moved",
      "copy.moved",
    ]);
  });

  it("moves nothing when one of the copies cannot move", async () => {
    const { store, vault, deckId, add } = await setup(2);
    const a = await add(unfiled);
    const sold = await add(unfiled);
    await vault.removeCopy(sold, { kind: "sold", price: null, buyer: null });
    const before = await store.readAll();
    const pulls = [a, sold].map((copyId) => ({ copyId, part: "main" as const }));
    await expect(vault.pullInto(deckId, pulls)).rejects.toSatisfy(code("COPY_GONE"));
    const nowhere = "00000000-0000-4000-8000-00000000dead" as DeckId;
    await expect(vault.pullInto(nowhere, pulls.slice(0, 1))).rejects.toSatisfy(
      code("PLACE_UNKNOWN"),
    );
    expect(vault.whereIs(a)).toEqual(unfiled);
    expect(await store.readAll()).toEqual(before);
  });

  it("replaces a copy in the deck: the new one takes its place, the old one goes to Unfiled", async () => {
    const { vault, places, add } = await setup(1);
    const old = await add(places.deck());
    const better = await add(places.pocket(1), bolt2);
    await vault.replaceInDeck(old, better);
    expect(vault.whereIs(better)).toEqual(places.deck());
    expect(vault.whereIs(old)).toEqual(unfiled);
    // A second tap decided on the same view changes nothing.
    await expect(vault.replaceInDeck(old, better)).rejects.toSatisfy(code("COPY_NOT_THERE"));
    await expect(vault.replaceInDeck(better, better)).rejects.toSatisfy(code("SAME_PLACE"));
    expect(vault.whereIs(better)).toEqual(places.deck());
  });
});
