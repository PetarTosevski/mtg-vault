import { describe, expect, it } from "vitest";
import type { PlaceScheme } from "@mtg/protocol";
import type { BinderState, BoxState } from "./collection.ts";
import {
  isToken,
  placesFor,
  sameScheme,
  schemeFromName,
  schemeName,
  sectionFor,
  type FiledCard,
} from "./place-schemes.ts";
import { Vault } from "./vault.ts";
import {
  FixtureCatalog,
  InMemoryEventStore,
  ManualClock,
  SequentialIds,
  fixturePrintings,
} from "./fakes/index.ts";

const colours = (identity: string) => ({ kind: "colours", identity }) as const;
const multicolour = { kind: "multicolour" } as const;

describe("schemeFromName", () => {
  it("reads a colour, a pair's name, colourless and multicolour from a binder's name", () => {
    expect(schemeFromName("Blue")).toEqual(colours("U"));
    expect(schemeFromName("my GREEN cards")).toEqual(colours("G"));
    expect(schemeFromName("Izzet")).toEqual(colours("UR"));
    expect(schemeFromName("Colorless & artifacts")).toEqual(colours(""));
    expect(schemeFromName("Gold cards")).toEqual(multicolour);
    expect(schemeFromName("Multicolour")).toEqual(multicolour);
  });

  it("proposes nothing when the name names no scheme, or more than one", () => {
    expect(schemeFromName("Trades")).toBeNull();
    expect(schemeFromName("")).toBeNull();
    expect(schemeFromName("Commons and uncommons")).toBeNull();
    expect(schemeFromName("Blue lands")).toBeNull();
    expect(schemeFromName("Black and white")).toBeNull();
    // A word inside another is no colour.
    expect(schemeFromName("Redundant copies")).toBeNull();
    expect(schemeFromName("Blue, the blue one")).toEqual(colours("U"));
  });
});

describe("schemeFromName with a rarity or lands (tracer F2)", () => {
  it("reads a rarity, alone or with a colour", () => {
    expect(schemeFromName("Blue commons")).toEqual({ ...colours("U"), rarity: "common" });
    expect(schemeFromName("Izzet uncommons")).toEqual({ ...colours("UR"), rarity: "uncommon" });
    expect(schemeFromName("Gold rares")).toEqual({ kind: "multicolour", rarity: "rare" });
    expect(schemeFromName("Uncommons")).toEqual({ kind: "rarity", rarity: "uncommon" });
    expect(schemeFromName("Rares and mythics")).toEqual({ kind: "rarity", rarity: "rare" });
  });

  it("reads lands: basic, non-basic, or both", () => {
    expect(schemeFromName("Basic lands")).toEqual({ kind: "lands", lands: "basic" });
    expect(schemeFromName("Basics")).toEqual({ kind: "lands", lands: "basic" });
    expect(schemeFromName("Non-basic lands")).toEqual({ kind: "lands", lands: "nonbasic" });
    expect(schemeFromName("Non Basic Lands")).toEqual({ kind: "lands", lands: "nonbasic" });
    expect(schemeFromName("Nonbasics")).toEqual({ kind: "lands", lands: "nonbasic" });
    expect(schemeFromName("Lands")).toEqual({ kind: "lands", lands: "all" });
    expect(schemeFromName("Basic / Non Basic lands")).toEqual({ kind: "lands", lands: "all" });
  });
});

describe("schemeName", () => {
  it("says a scheme in words", () => {
    expect(schemeName(colours("U"))).toBe("Blue");
    expect(schemeName(colours("UR"))).toBe("Blue and red (Izzet)");
    expect(schemeName(colours("WUB"))).toBe("White, blue and black (Esper)");
    expect(schemeName(colours(""))).toBe("Colourless");
    expect(schemeName(multicolour)).toBe("Multicolour");
    expect(schemeName({ ...colours("U"), rarity: "common" })).toBe("Blue · commons");
    expect(schemeName({ kind: "multicolour", rarity: "rare" })).toBe(
      "Multicolour · rares and mythics",
    );
    expect(schemeName({ kind: "rarity", rarity: "uncommon" })).toBe("Uncommons");
    expect(schemeName({ kind: "lands", lands: "basic" })).toBe("Basic lands");
    expect(schemeName({ kind: "lands", lands: "nonbasic" })).toBe("Non-basic lands");
    expect(schemeName({ kind: "lands", lands: "all" })).toBe("Lands");
  });
});

describe("sameScheme", () => {
  it("compares what two schemes are for", () => {
    expect(sameScheme(null, null)).toBe(true);
    expect(sameScheme(colours("U"), colours("U"))).toBe(true);
    expect(sameScheme(colours("U"), colours("UR"))).toBe(false);
    expect(sameScheme(colours(""), null)).toBe(false);
    expect(sameScheme(multicolour, multicolour)).toBe(true);
    expect(sameScheme(colours("U"), { ...colours("U"), rarity: "common" })).toBe(false);
    expect(sameScheme({ kind: "rarity", rarity: "rare" }, { kind: "rarity", rarity: "rare" })).toBe(
      true,
    );
    expect(sameScheme({ kind: "lands", lands: "basic" }, { kind: "lands", lands: "all" })).toBe(
      false,
    );
  });
});

describe("a binder's scheme in the vault (tracer F1)", () => {
  async function open() {
    const store = new InMemoryEventStore();
    const deps = {
      store,
      catalog: new FixtureCatalog(fixturePrintings),
      clock: new ManualClock(),
      ids: new SequentialIds(),
    };
    return { store, deps, vault: await Vault.open(deps) };
  }
  const types = async (store: InMemoryEventStore) => (await store.readAll()).map((e) => e.type);

  it("creates a binder without a scheme, or with the one chosen", async () => {
    const { store, vault } = await open();
    const rares = await vault.createBinder("Rares");
    const blue = await vault.createBinder("Blue", colours("U"));
    expect(vault.binders().find((b) => b.id === rares)?.scheme).toBeNull();
    expect(vault.binders().find((b) => b.id === blue)?.scheme).toEqual(colours("U"));
    expect(await types(store)).toEqual(["binder.created", "binder.created", "binder.scheme-set"]);
  });

  it("changes and clears a scheme, once per change, and keeps it across a reopen", async () => {
    const { store, deps, vault } = await open();
    const id = await vault.createBinder("Rares");
    await vault.setBinderScheme(id, multicolour);
    await vault.setBinderScheme(id, multicolour);
    expect((await types(store)).filter((type) => type === "binder.scheme-set")).toHaveLength(1);
    expect((await Vault.open(deps)).binders()[0]?.scheme).toEqual(multicolour);

    await vault.setBinderScheme(id, null);
    expect(vault.binders()[0]?.scheme).toBeNull();
    expect((await Vault.open(deps)).binders()[0]?.scheme).toBeNull();
  });

  it("refuses a scheme for a binder that does not exist", async () => {
    const { vault } = await open();
    await expect(
      vault.setBinderScheme("00000000-0000-4000-8000-00000000dead" as never, multicolour),
    ).rejects.toMatchObject({ code: "PLACE_UNKNOWN" });
  });
});

describe("placesFor (tracer F2)", () => {
  const id = (n: number) => `00000000-0000-4000-8000-${String(n).padStart(12, "0")}`;
  const binder = (n: number, scheme: PlaceScheme | null): BinderState => ({
    id: id(n) as BinderState["id"],
    name: `Binder ${n}`,
    forTrade: false,
    public: false,
    scheme,
  });
  const box = (n: number, scheme: PlaceScheme | null, sections: string[] = []): BoxState => ({
    id: id(n) as BoxState["id"],
    name: `Box ${n}`,
    sections: sections.map((name, i) => ({ id: id(n * 100 + i) as never, name })),
    scheme,
  });
  const card = (colours: string, rarity: FiledCard["rarity"], typeLine = "Instant"): FiledCard => ({
    colours,
    rarity,
    typeLine,
    foil: false,
  });
  const numbers = (found: ReturnType<typeof placesFor>) =>
    found.map((place) =>
      Number((place.kind === "binder" ? place.binderId : place.boxId).slice(-3)),
    );

  const places = {
    binders: [binder(1, colours("U")), binder(2, colours("R")), binder(3, null)],
    boxes: [
      box(11, { ...colours("U"), rarity: "common" }),
      box(12, { ...colours("U"), rarity: "uncommon" }),
      box(13, { kind: "rarity", rarity: "common" }),
      box(14, { kind: "lands", lands: "basic" }),
      box(15, { kind: "lands", lands: "nonbasic" }),
      box(16, { kind: "lands", lands: "all" }),
    ],
  };

  it("offers the place that names the colour and the rarity first, then the rarity, then the colour", () => {
    expect(numbers(placesFor(card("U", "common"), places))).toEqual([11, 13, 1]);
    expect(numbers(placesFor(card("U", "uncommon"), places))).toEqual([12, 1]);
    expect(numbers(placesFor(card("U", "rare"), places))).toEqual([1]);
    expect(numbers(placesFor(card("G", "common"), places))).toEqual([13]);
    expect(numbers(placesFor(card("G", "rare"), places))).toEqual([]);
  });

  it("counts a mythic as a rare, and a special printing as no named rarity", () => {
    const rares = { binders: [binder(1, { ...colours("U"), rarity: "rare" })], boxes: [] };
    expect(numbers(placesFor(card("U", "mythic"), rares))).toEqual([1]);
    expect(numbers(placesFor(card("U", "special"), rares))).toEqual([]);
    expect(numbers(placesFor(card("U", "special"), places))).toEqual([1]);
  });

  it("offers a multicolour card its exact or Multicolour place, and otherwise each colour's place", () => {
    expect(numbers(placesFor(card("UR", "rare"), places))).toEqual([1, 2]);
    const exact = { binders: [...places.binders, binder(4, colours("UR"))], boxes: [] };
    expect(numbers(placesFor(card("UR", "rare"), exact))).toEqual([4]);
    const gold = { binders: [...places.binders, binder(5, { kind: "multicolour" })], boxes: [] };
    expect(numbers(placesFor(card("UR", "rare"), gold))).toEqual([5]);
    // A place for any colour is no reason to leave the colours' places out.
    expect(numbers(placesFor(card("UR", "common"), places))).toEqual([11, 13, 1, 2]);
    expect(numbers(placesFor(card("U", "rare"), gold))).toEqual([1]);
  });

  it("offers a land only places for lands, the closer one first", () => {
    const island = card("", "common", "Basic Land — Island");
    expect(numbers(placesFor(island, places))).toEqual([14, 16]);
    const snow = card("", "common", "Basic Snow Land — Island");
    expect(numbers(placesFor(snow, places))).toEqual([14, 16]);
    const shock = card("", "rare", "Land — Island Mountain");
    expect(numbers(placesFor(shock, places))).toEqual([15, 16]);
    // A card with a land on its back is filed by its front.
    const pathway = card("U", "rare", "Instant // Land");
    expect(numbers(placesFor(pathway, places))).toEqual([1]);
    expect(numbers(placesFor(card("", "uncommon", "Artifact"), places))).toEqual([]);
  });

  it("offers a foil the foils place first, and a non-foil never (tracer F3)", () => {
    const withFoils = { ...places, binders: [...places.binders, binder(6, { kind: "foils" })] };
    expect(numbers(placesFor({ ...card("U", "common"), foil: true }, withFoils))).toEqual([
      6, 11, 13, 1,
    ]);
    const island = { ...card("", "common", "Basic Land — Island"), foil: true };
    expect(numbers(placesFor(island, withFoils))).toEqual([6, 14, 16]);
    expect(numbers(placesFor(card("U", "common"), withFoils))).toEqual([11, 13, 1]);
    expect(schemeFromName("Foils")).toEqual({ kind: "foils" });
    expect(schemeFromName("Blue foils")).toBeNull();
    expect(schemeName({ kind: "foils" })).toBe("Foils");
    expect(sameScheme({ kind: "foils" }, { kind: "foils" })).toBe(true);
  });

  it("offers a token only tokens places (tracer F5)", () => {
    const withTokens = { ...places, boxes: [...places.boxes, box(17, { kind: "tokens" })] };
    const goblin = card("R", "common", "Token Creature — Goblin");
    expect(numbers(placesFor(goblin, withTokens))).toEqual([17]);
    expect(numbers(placesFor(goblin, places))).toEqual([]);
    expect(numbers(placesFor(card("", "common", "Emblem — Chandra"), withTokens))).toEqual([17]);
    expect(numbers(placesFor(card("", "common", "Token Land — Island"), withTokens))).toEqual([17]);
    expect(numbers(placesFor(card("R", "common"), withTokens))).toEqual([13, 2]);
    expect(isToken("Token Creature — Goblin")).toBe(true);
    expect(isToken("Creature — Goblin")).toBe(false);
    expect(schemeFromName("Tokens")).toEqual({ kind: "tokens" });
    expect(schemeFromName("Red tokens")).toBeNull();
    expect(schemeName({ kind: "tokens" })).toBe("Tokens");
  });

  it("finds the section of a box named for the card's colours", () => {
    const sorted = box(20, null, ["White", "blue ", "Colourless", "Multicolour"]);
    expect(sectionFor(card("U", "common"), sorted)?.name).toBe("blue ");
    expect(sectionFor(card("", "common", "Artifact"), sorted)?.name).toBe("Colourless");
    expect(sectionFor(card("UR", "common"), sorted)?.name).toBe("Multicolour");
    expect(sectionFor(card("R", "common"), sorted)).toBeUndefined();
    expect(sectionFor(card("", "common", "Basic Land — Island"), sorted)).toBeUndefined();
  });
});

describe("a box's scheme in the vault (tracer F2)", () => {
  async function open() {
    const store = new InMemoryEventStore();
    const deps = {
      store,
      catalog: new FixtureCatalog(fixturePrintings),
      clock: new ManualClock(),
      ids: new SequentialIds(),
    };
    return { store, deps, vault: await Vault.open(deps) };
  }
  const commons = { kind: "colours", identity: "U", rarity: "common" } as const;

  it("creates a box without a scheme or with the one chosen, changes it once per change and keeps it", async () => {
    const { store, deps, vault } = await open();
    const bulk = await vault.createBox("Bulk", ["White"]);
    const blue = await vault.createBox("Blue commons", [], commons);
    expect(vault.boxes().find((b) => b.id === bulk)?.scheme).toBeNull();
    expect(vault.boxes().find((b) => b.id === blue)?.scheme).toEqual(commons);

    await vault.setBoxScheme(bulk, { kind: "lands", lands: "basic" });
    await vault.setBoxScheme(bulk, { kind: "lands", lands: "basic" });
    await vault.setBoxScheme(blue, null);
    const types = (await store.readAll()).map((event) => event.type);
    expect(types.filter((type) => type === "box.scheme-set")).toHaveLength(3);
    const again = await Vault.open(deps);
    expect(again.boxes().find((b) => b.id === bulk)?.scheme).toEqual({
      kind: "lands",
      lands: "basic",
    });
    expect(again.boxes().find((b) => b.id === blue)?.scheme).toBeNull();
  });

  it("refuses a scheme for a box that does not exist", async () => {
    const { vault } = await open();
    await expect(
      vault.setBoxScheme("00000000-0000-4000-8000-00000000dead" as never, commons),
    ).rejects.toMatchObject({ code: "PLACE_UNKNOWN" });
  });
});
