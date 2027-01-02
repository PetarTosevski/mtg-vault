import { VaultEvent } from "@mtg/protocol";
import type { DeckId, Location } from "@mtg/protocol";
import { describe, expect, it } from "vitest";
import { Vault, filingPlace, isVaultError, roleOf, targetOf, wishesFilledBy } from "./index.ts";
import {
  FixtureCatalog,
  InMemoryEventStore,
  ManualClock,
  SequentialIds,
  fixturePrintings,
} from "./testing/index.ts";

const [sol, bolt, , boltM10, krenko] = fixturePrintings;
const nm = { finish: "nonfoil", condition: "NM", language: "en" } as const;
const unfiled = { kind: "unfiled" } as const;
const code = (expected: string) => (error: unknown) =>
  isVaultError(error) && error.code === expected;

async function setup() {
  const store = new InMemoryEventStore();
  const catalog = new FixtureCatalog(fixturePrintings);
  const deps = { store, catalog, clock: new ManualClock(), ids: new SequentialIds() };
  const vault = await Vault.open(deps);
  return { store, catalog, deps, vault };
}

describe("a scanned card (tracers P3 and P4)", () => {
  it("fills a wish for a deck in the part its list misses it in, one at a time, and undo restores both", async () => {
    const { deps, vault } = await setup();
    const deckId = await vault.createDeck("Goblins", "commander", "list");
    await vault.listCard(deckId, krenko!.id, "commander");
    const wishId = await vault.addWish({ printingId: krenko!.id, count: 2, decks: [deckId] });
    const card = {
      printingId: krenko!.id,
      attributes: nm,
      to: unfiled,
      fills: { wishId, deckId },
    };
    const first = await vault.addScanned(card);
    expect(vault.whereIs(first.copyId)).toEqual({ kind: "deck", deckId, part: "commander" });
    expect(vault.wishes()).toMatchObject([{ id: wishId, count: 1 }]);
    const second = await vault.addScanned(card);
    // Its list misses no other: it joins the deck's cards.
    expect(vault.whereIs(second.copyId)).toMatchObject({ part: "main" });
    expect(vault.wishes()).toEqual([]);
    await expect(vault.addScanned(card)).rejects.toSatisfy(code("WISH_UNKNOWN"));
    expect(vault.copies()).toHaveLength(2);

    await vault.undoScan(second);
    expect(vault.wishes()).toMatchObject([{ count: 1, decks: [deckId] }]);
    await vault.undoScan(first);
    expect(vault.copies()).toEqual([]);
    // The first wish left the list, so its copy comes back as its own entry.
    expect(vault.wishes().reduce((sum, wish) => sum + wish.count, 0)).toBe(2);
    await expect(vault.undoScan(first)).rejects.toSatisfy(code("COPY_GONE"));
    expect((await Vault.open(deps)).wishes()).toEqual(vault.wishes());
  });

  it("goes to the chosen place otherwise, and counts a wish for no deck", async () => {
    const { vault } = await setup();
    const binderId = await vault.createBinder("Rares");
    const wishId = await vault.addWish({ printingId: sol!.id });
    const scan = await vault.addScanned({
      printingId: sol!.id,
      attributes: nm,
      to: { kind: "binder", binderId },
      fills: { wishId, deckId: null },
    });
    expect(vault.whereIs(scan.copyId)).toMatchObject({ kind: "binder", page: 1, row: 1 });
    expect(vault.wishes()).toEqual([]);
    const plain = await vault.addScanned({ printingId: sol!.id, attributes: nm, to: unfiled });
    expect(plain.filled).toBeNull();
    await vault.undoScan(plain);
    expect(vault.copies()).toHaveLength(1);
  });

  it("fills only wishes its printing and condition satisfy", async () => {
    const { vault, catalog } = await setup();
    const anyBolt = await vault.addWish({ printingId: bolt!.id });
    const exact = await vault.addWish({
      printingId: bolt!.id,
      target: { kind: "printing", printingId: bolt!.id },
    });
    const mint = await vault.addWish({ printingId: bolt!.id, minCondition: "NM" });
    await vault.addWish({ printingId: sol!.id });
    const all = { all: await catalog.printingsOf(bolt!.oracleId), usual: bolt };
    const filled = (printing = bolt!, condition: "NM" | "HP" = "NM") =>
      wishesFilledBy(vault.wishes(), { printing, condition }, all, "cardmarket").map((w) => w.id);
    expect(filled()).toEqual([anyBolt, exact, mint]);
    expect(filled(boltM10)).toEqual([anyBolt, mint]);
    expect(filled(bolt, "HP")).toEqual([anyBolt, exact]);
  });

  it("is filed where a rule needs no answer, and never to bulk when it is valuable", async () => {
    const { vault } = await setup();
    const red = { kind: "colours", identity: "R" } as const;
    const card = { colours: "R", typeLine: "Instant", rarity: "common", foil: false } as const;
    const places = () => ({ binders: vault.binders(), boxes: vault.boxes() });
    expect(filingPlace(card, places(), false)).toBeNull();
    const sectioned = await vault.createBox("Commons", ["Blue"], {
      kind: "rarity",
      rarity: "common",
    });
    // Its section would have to be picked: passed over.
    expect(filingPlace(card, places(), false)).toBeNull();
    const boxId = await vault.createBox("Red bulk", [], red);
    expect(filingPlace(card, places(), false)).toEqual({ kind: "box", boxId, sectionId: null });
    expect(filingPlace(card, places(), true)).toBeNull();
    const binderId = await vault.createBinder("Red", red);
    expect(filingPlace(card, places(), true)).toEqual({ kind: "binder", binderId });
    expect(filingPlace({ ...card, colours: "U" }, places(), false)).toMatchObject({
      boxId: sectioned,
    });
  });
});

describe("a card taken out of a deck (mtg-e3t.74)", () => {
  const inDeck = (deckId: DeckId, part: "main" | "commander" = "main"): Location => ({
    kind: "deck",
    deckId,
    part,
  });

  it("goes back where it came from, or to Unfiled when it has no place", async () => {
    const { vault } = await setup();
    const deckId = await vault.createDeck("Burn", "modern");
    const other = await vault.createDeck("Goblins", "commander");
    const binderId = await vault.createBinder("Rares");
    const pocket: Location = { kind: "binder", binderId, page: 2, row: 1, column: 3 };
    const add = (to: Location) => vault.addCopy({ printingId: bolt!.id, attributes: nm, to });
    const filed = await add(pocket);
    await vault.moveCopy(filed, inDeck(deckId));
    expect(vault.homeOf(filed)).toEqual(pocket);
    expect(await vault.takeOut(filed)).toEqual(pocket);
    await expect(vault.takeOut(filed)).rejects.toSatisfy(code("COPY_NOT_THERE"));

    // Its pocket was filled meanwhile.
    await vault.moveCopy(filed, inDeck(deckId));
    await add(pocket);
    expect(await vault.takeOut(filed)).toEqual(unfiled);
    // Added straight into the deck.
    expect(await vault.takeOut(await add(inDeck(deckId)))).toEqual(unfiled);

    // From another deck: back there, unless another card leads it now or it is gone.
    const leader = await add(inDeck(other, "commander"));
    await vault.moveCopy(leader, inDeck(deckId));
    expect(vault.homeOf(leader)).toEqual(inDeck(other, "commander"));
    const next = await add(inDeck(other, "commander"));
    expect(vault.homeOf(leader)).toEqual(unfiled);
    await vault.takeOut(next);
    await vault.deleteDeck(other);
    expect(await vault.takeOut(leader)).toEqual(unfiled);
  });

  it("goes back too when another copy takes its place", async () => {
    const { vault } = await setup();
    const deckId = await vault.createDeck("Burn", "modern");
    const boxId = await vault.createBox("Bulk", []);
    const box: Location = { kind: "box", boxId, sectionId: null };
    const old = await vault.addCopy({ printingId: bolt!.id, attributes: nm, to: box });
    const better = await vault.addCopy({ printingId: boltM10!.id, attributes: nm });
    await vault.moveCopy(old, inDeck(deckId));
    await vault.replaceInDeck(old, better);
    expect(vault.whereIs(old)).toEqual(box);
    expect(vault.whereIs(better)).toEqual(inDeck(deckId));
  });
});

describe("a card's role corrected in a deck (mtg-i1y.59)", () => {
  it("counts there only, until it goes back to the automatic one", async () => {
    const { store, catalog, vault } = await setup();
    const deckId = await vault.createDeck("Burn", "modern");
    await vault.createDeck("Goblins", "commander");
    const rules = (await catalog.rulesOf(bolt!.id))!;
    const roles = () => vault.decks().map((deck) => roleOf(rules, deck.cardRoles));
    expect(roles()).toEqual(["interaction", "interaction"]);
    await vault.setCardRole(deckId, bolt!.oracleId, "plan");
    await vault.setCardRole(deckId, bolt!.oracleId, "plan");
    expect(roles()).toEqual(["plan", "interaction"]);
    expect(roleOf(undefined, vault.decks()[0]!.cardRoles)).toBe("unknown");
    await vault.setCardRole(deckId, bolt!.oracleId, null);
    expect(roles()).toEqual(["interaction", "interaction"]);
    const set = (await store.readAll()).filter((e) => e.type === "deck.card-role-set");
    expect(set).toHaveLength(2);
    expect(VaultEvent.parse(set[0])).toEqual(set[0]);
  });
});

describe("how many cards of a role a deck aims for (mtg-e3t.73)", () => {
  it("starts at the usual number for Commander, and is the deck's own once set", async () => {
    const { store, vault } = await setup();
    const fast = await vault.createDeck("Fast", "commander");
    await vault.createDeck("Slow", "commander");
    const burn = await vault.createDeck("Burn", "modern");
    const lands = () => vault.decks().map((deck) => targetOf(deck, "land"));
    expect(lands()).toEqual([37, 37, null]);
    await vault.targetRole(fast, "land", 33);
    await vault.targetRole(fast, "land", 33);
    await vault.targetRole(burn, "land", 0);
    expect(lands()).toEqual([33, 37, 0]);
    expect(targetOf(vault.decks()[0]!, "ramp")).toBe(10);
    await vault.targetRole(fast, "land", null);
    await vault.targetRole(burn, "land", null);
    expect(lands()).toEqual([37, 37, null]);
    const set = (await store.readAll()).filter((e) => e.type === "deck.role-targeted");
    expect(set).toHaveLength(4);
    expect(VaultEvent.parse(set[0])).toEqual(set[0]);
    await expect(vault.targetRole(fast, "land", 100)).rejects.toThrow();
  });
});
