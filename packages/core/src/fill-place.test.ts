import { PlaceScheme, VaultEvent } from "@mtg/protocol";
import type { CopyId, IntakeDestination, Rarity } from "@mtg/protocol";
import { describe, expect, it } from "vitest";
import {
  BULK_LINE,
  COLOUR_COMBINATIONS,
  Vault,
  coloursInWords,
  filedCard,
  filingPlace,
  placesFor,
  planFill,
  schemeCards,
  schemeFromName,
  type FiledCard,
  type PlaceToFill,
  type WaitingCopy,
} from "./index.ts";
import {
  FixtureCatalog,
  InMemoryEventStore,
  ManualClock,
  SequentialIds,
  fixturePrintings,
} from "./testing/index.ts";

const [sol] = fixturePrintings;
const nm = { finish: "nonfoil", condition: "NM", language: "en" } as const;
const unfiled = { kind: "unfiled" } as const;
const at = "2026-12-14T00:00:00.000Z";

const card = (
  colours: string,
  rarity: Rarity = "common",
  typeLine = "Creature",
  foil = false,
): FiledCard => ({ colours, rarity, typeLine, foil });
const blueUncommons = { kind: "colours", identity: "U", rarity: "uncommon" } as const;
const esper = { kind: "colours", identity: "WUB" } as const;
const multicolour = { kind: "multicolour" } as const;
const boxOf = (scheme: PlaceScheme, ...sections: string[]): PlaceToFill<{ name: string }> => ({
  kind: "box",
  scheme,
  sections: sections.map((name) => ({ name })),
});

async function setup() {
  const store = new InMemoryEventStore();
  const catalog = new FixtureCatalog(fixturePrintings);
  const deps = { store, catalog, clock: new ManualClock(), ids: new SequentialIds() };
  const vault = await Vault.open(deps);
  const facts = new Map<CopyId, { card: FiledCard | undefined; amount: number | null }>();
  /** A copy in Unfiled the card list says these things about. */
  const add = async (about: FiledCard | undefined, amount: number | null = 20) => {
    const id = await vault.addCopy({ printingId: sol!.id, attributes: nm });
    facts.set(id, { card: about, amount });
    return id;
  };
  const waiting = () =>
    vault.copiesAt(unfiled).map((copy): WaitingCopy => {
      const { card: about, amount } = facts.get(copy.id)!;
      const price =
        amount === null
          ? undefined
          : ({ amount, currency: "EUR", source: "cardmarket", finish: "nonfoil", at } as const);
      return { copy, card: about, price };
    });
  const plan = (place: PlaceToFill<{ name: string }>) => {
    const { moving, staying } = planFill(waiting(), place);
    return {
      moving: moving.map(({ copy, section }) => [copy.id, section?.name ?? null]),
      staying: Object.fromEntries([...staying].map(([why, all]) => [why, all.map((c) => c.id)])),
    };
  };
  return { deps, store, vault, add, plan };
}

describe("the waiting cards a place's scheme is for (tracer B1)", () => {
  it("are the cheap blue uncommons for a blue uncommons box; one without a price is never a cheap one", async () => {
    const { vault, add, plan } = await setup();
    const cheap = await add(card("U", "uncommon"), BULK_LINE - 1);
    const atLine = await add(card("U", "uncommon"), BULK_LINE);
    const noPrice = await add(card("U", "uncommon"), null);
    const lent = await add(card("U", "uncommon"));
    await vault.markCopy(lent, { lent: { to: "Ana" } });
    const signed = await add(card("U", "uncommon"));
    await vault.editCopy(signed, { signed: true });
    const unknown = await add(undefined);
    for (const other of [
      card("U"),
      card("W", "uncommon"),
      card("WU", "uncommon"),
      card("U", "uncommon", "Land"),
      card("U", "uncommon", "Token Creature"),
    ])
      await add(other);
    expect(plan(boxOf(blueUncommons))).toEqual({
      moving: [[cheap, null]],
      staying: {
        price: [atLine],
        "no-price": [noPrice],
        lent: [lent],
        "set-apart": [signed],
        unknown: [unknown],
      },
    });
    // A binder is where the dear ones go: only what is not here stays.
    expect(plan({ ...boxOf(blueUncommons), kind: "binder" })).toEqual({
      moving: [cheap, atLine, noPrice, signed].map((id) => [id, null]),
      staying: { lent: [lent], unknown: [unknown] },
    });
  });

  it("go to their section, and stay when a box has none for them", async () => {
    const { add, plan } = await setup();
    const white = await add(card("W"));
    const gold = await add(card("WU"));
    const red = await add(card("R"));
    expect(
      plan(boxOf({ kind: "rarity", rarity: "common" }, "White", "Blue", "Multicolour")),
    ).toEqual({
      moving: [
        [white, "White"],
        [gold, "Multicolour"],
      ],
      staying: { section: [red] },
    });
  });

  it("are exactly Esper for an Esper place, and any two colours or more for a multicolour one", async () => {
    const { add, plan } = await setup();
    const wub = await add(card("WUB"));
    const wu = await add(card("WU"));
    const all = await add(card("WUBRG"));
    await add(card("W"));
    expect(plan(boxOf(esper)).moving).toEqual([[wub, null]]);
    expect(plan(boxOf(multicolour)).moving).toEqual([wub, wu, all].map((id) => [id, null]));
  });
});

describe("filling a place (tracer B1)", () => {
  it("moves every card once, in new pockets of a binder, and undo brings back those still there", async () => {
    const { deps, store, vault, add } = await setup();
    const binderId = await vault.createBinder("Blue");
    await vault.addCopy({
      printingId: sol!.id,
      attributes: nm,
      to: { kind: "binder", binderId, page: 1, row: 3, column: 2 },
    });
    const boxId = await vault.createBox("Bulk", []);
    const [a, b, c] = [await add(card("U")), await add(card("U")), await add(card("W"))];
    const cards: { copyId: CopyId; to: IntakeDestination }[] = [
      { copyId: a, to: { kind: "binder", binderId } },
      { copyId: b, to: { kind: "binder", binderId } },
      { copyId: c, to: { kind: "box", boxId, sectionId: null } },
    ];
    // A double press: the second finds nothing left to move.
    const [placed, again] = await Promise.all([vault.fillPlace(cards), vault.fillPlace(cards)]);
    expect(again).toEqual([]);
    expect(placed.map(({ to }) => to)).toEqual([
      { kind: "binder", binderId, page: 1, row: 3, column: 3 },
      { kind: "binder", binderId, page: 2, row: 1, column: 1 },
      { kind: "box", boxId, sectionId: null },
    ]);
    for (const event of await store.readAll()) expect(VaultEvent.parse(event)).toEqual(event);

    // A card moved on since stays where it went.
    await vault.moveCopy(c, vault.nextPocket(binderId));
    await vault.undoFill(placed);
    await vault.undoFill(placed);
    expect(vault.copiesAt(unfiled).map(({ id }) => id)).toEqual([a, b]);
    expect(vault.whereIs(c)).toMatchObject({ kind: "binder" });
    expect((await store.readAll()).filter((e) => e.type === "copy.moved")).toHaveLength(6);
    expect((await Vault.open(deps)).copies()).toEqual(vault.copies());
  });

  it("never takes a card from another place, and moves all or none", async () => {
    const { vault, add } = await setup();
    const boxId = await vault.createBox("Bulk", []);
    const other = await vault.createBox("Other", []);
    const kept = await add(card("U"));
    const waits = await add(card("U"));
    await vault.moveCopy(kept, { kind: "box", boxId: other, sectionId: null });
    const to = { kind: "box", boxId, sectionId: null } as const;
    expect(
      await vault.fillPlace([
        { copyId: kept, to },
        { copyId: waits, to },
      ]),
    ).toEqual([{ copyId: waits, to }]);
    const more = await add(card("U"));
    await expect(
      vault.fillPlace([
        { copyId: more, to },
        { copyId: await add(card("U")), to: { ...to, sectionId: boxId as never } },
      ]),
    ).rejects.toMatchObject({ code: "PLACE_UNKNOWN" });
    expect(vault.whereIs(more)).toEqual(unfiled);
  });
});

describe("colour combinations (decision mtg-i1y.125)", () => {
  it("are all 26, each once, and each a scheme every release reads", () => {
    const identities = COLOUR_COMBINATIONS.map(({ identity }) => identity);
    expect(new Set(identities).size).toBe(26);
    for (const identity of identities) {
      expect(identity.length).toBeGreaterThanOrEqual(2);
      const scheme = { kind: "colours", identity };
      expect(PlaceScheme.parse(scheme)).toEqual(scheme);
    }
    expect(COLOUR_COMBINATIONS.filter(({ identity }) => identity.length === 2)).toHaveLength(10);
    expect(COLOUR_COMBINATIONS.filter(({ identity }) => identity.length === 3)).toHaveLength(10);
    expect(coloursInWords("WUB")).toBe("white, blue and black");
  });

  it("are proposed from a name", () => {
    expect(schemeFromName("Bulk Esper")).toEqual(esper);
    expect(schemeFromName("Grixis commons")).toEqual({
      kind: "colours",
      identity: "UBR",
      rarity: "common",
    });
    expect(schemeFromName("Five-colour")).toEqual({ kind: "colours", identity: "WUBRG" });
    expect(schemeFromName("Esper and Grixis")).toBeNull();
  });

  it("come before plain multicolour wherever a card is filed, whichever box is older", async () => {
    const { vault } = await setup();
    const gold = await vault.createBox("Gold", [], multicolour);
    const mine = await vault.createBox("Esper", [], esper);
    const places = { binders: vault.binders(), boxes: vault.boxes() };
    expect(placesFor(card("WUB"), places)).toEqual([
      { kind: "box", boxId: mine },
      { kind: "box", boxId: gold },
    ]);
    expect(filingPlace(card("WUB"), places, false)).toMatchObject({ boxId: mine });
    expect(filingPlace(card("UBR"), places, false)).toMatchObject({ boxId: gold });
  });

  it("says how many cards of a scheme", () => {
    expect(schemeCards(blueUncommons, 37)).toBe("37 blue uncommons");
    expect(schemeCards(blueUncommons, 1)).toBe("1 blue uncommon");
    expect(schemeCards(esper, 2)).toBe("2 Esper cards");
    expect(schemeCards({ kind: "colours", identity: "WUBRG", rarity: "rare" }, 2)).toBe(
      "2 five-colour rares and mythics",
    );
    expect(schemeCards({ kind: "colours", identity: "" }, 1)).toBe("1 colourless card");
    expect(schemeCards({ kind: "multicolour", rarity: "rare" }, 1)).toBe(
      "1 multicolour rare or mythic",
    );
    expect(schemeCards({ kind: "rarity", rarity: "common" }, 3)).toBe("3 commons");
    expect(schemeCards({ kind: "lands", lands: "nonbasic" }, 3)).toBe("3 non-basic lands");
    expect(schemeCards({ kind: "lands", lands: "all" }, 1)).toBe("1 land");
    expect(schemeCards({ kind: "foils" }, 2)).toBe("2 foils");
    expect(schemeCards({ kind: "tokens" }, 1)).toBe("1 token");
  });
});

it("asks filing nothing about a card the card list does not fully know", () => {
  expect(filedCard(sol, undefined, undefined, "nonfoil")).toBeUndefined();
});
