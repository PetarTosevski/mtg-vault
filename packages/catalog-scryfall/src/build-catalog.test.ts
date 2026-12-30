import { CatalogFileV7 } from "@mtg/protocol";
import type { CardTag } from "@mtg/protocol";
import { describe, expect, it } from "vitest";
import { buildCatalog as buildAt } from "./index.ts";
import type { Tagged } from "./index.ts";

// Hand-made Scryfall records (rule Q3): ids are made up, names only for reading.
const uuid = (n: number) => `00000000-0000-4000-8000-${n.toString(16).padStart(12, "0")}`;
const BOLT = uuid(1);
const ART_A = uuid(901);
const ART_B = uuid(902);

function card(n: number, overrides: Record<string, unknown> = {}) {
  return {
    object: "card",
    id: uuid(100 + n),
    oracle_id: BOLT,
    name: "Lightning Bolt",
    lang: "en",
    set: `s${n}`,
    set_type: "core",
    collector_number: String(n),
    rarity: "common",
    released_at: `20${String(10 + n).padStart(2, "0")}-01-01`,
    digital: false,
    promo: false,
    games: ["paper", "mtgo"],
    illustration_id: ART_A,
    layout: "normal",
    type_line: "Instant",
    cmc: 1,
    color_identity: ["R"],
    legalities: LEGALITIES,
    oracle_text: "Lightning Bolt deals 3 damage to any target.",
    ...overrides,
  };
}

/** Lightning Bolt's, near enough. */
const LEGALITIES = {
  commander: "legal",
  standard: "not_legal",
  pioneer: "not_legal",
  modern: "legal",
  legacy: "legal",
  vintage: "legal",
  pauper: "legal",
  oathbreaker: "legal",
};

const lines = (...records: object[]) => records.map((r) => JSON.stringify(r));

/** When the bulk file was updated, as Scryfall's index says. */
const PRICES_AT = "2026-12-14T22:06:57.193+00:00";
const buildCatalog = (input: AsyncIterable<string> | Iterable<string>) => buildAt(input, PRICES_AT);
const NO_PRICES = [null, null, null, null, null, null];

describe("what a search asks about a card (tracer S1b)", () => {
  const textOf = async (overrides: Record<string, unknown>) =>
    (await buildCatalog(lines(card(1, overrides)))).catalog.cards[0]![5];

  it("keeps a card's cost, colours, rules text, numbers and keywords", async () => {
    expect(
      await textOf({
        mana_cost: "{2}{R}{R}",
        colors: ["R"],
        oracle_text: "Haste",
        power: "3",
        toughness: "3",
        keywords: ["Haste"],
      }),
    ).toEqual({
      manaCost: "{2}{R}{R}",
      colours: "R",
      text: "Haste",
      power: "3",
      toughness: "3",
      keywords: ["Haste"],
    });
    expect(await textOf({ mana_cost: "{3}", colors: [], oracle_text: "", loyalty: "4" })).toEqual({
      manaCost: "{3}",
      colours: "",
      text: "",
      loyalty: "4",
    });
  });

  it("leaves out what a card does not have", async () => {
    expect(await textOf({ oracle_text: undefined, keywords: [] })).toEqual({
      manaCost: "",
      colours: "",
      text: "",
    });
  });

  it("puts the faces of a two-faced card together, colours in WUBRG order", async () => {
    expect(
      await textOf({
        oracle_text: undefined,
        card_faces: [
          { mana_cost: "{1}{G}", colors: ["G"], oracle_text: "Front", power: "2", toughness: "1" },
          { mana_cost: "", colors: ["W", "G"], oracle_text: "Back", power: "5", toughness: "5" },
        ],
      }),
    ).toEqual({
      manaCost: "{1}{G}",
      colours: "WG",
      text: "Front\n//\nBack",
      power: "2",
      toughness: "1",
    });
  });

  it("keeps a split card's own cost and colours, with both halves' text", async () => {
    expect(
      await textOf({
        mana_cost: "{1}{R} // {3}{U}",
        colors: ["U", "R"],
        oracle_text: undefined,
        card_faces: [
          { mana_cost: "{1}{R}", oracle_text: "One half" },
          { mana_cost: "{3}{U}", oracle_text: "Other half" },
        ],
      }),
    ).toEqual({ manaCost: "{1}{R} // {3}{U}", colours: "UR", text: "One half\n//\nOther half" });
  });
});

describe("buildCatalog", () => {
  it("keeps paper printings, grouped by card and newest first, as a valid catalog", async () => {
    const { catalog, invalid } = await buildCatalog(
      lines(
        card(1),
        card(3),
        card(2),
        card(4, { digital: true, games: ["arena"] }),
        card(5, { games: ["mtgo"] }),
      ),
    );
    expect(invalid).toBe(0);
    expect(CatalogFileV7.omit({ version: true }).parse(catalog)).toEqual(catalog);
    expect(catalog.pricesAt).toBe(PRICES_AT);
    expect(catalog.cards).toHaveLength(1);
    const [oracleId, name, , printings] = catalog.cards[0]!;
    expect([oracleId, name]).toEqual([BOLT, "Lightning Bolt"]);
    expect(printings.map((p) => p[1])).toEqual(["s3", "s2", "s1"]);
    expect(printings[0]).toEqual([uuid(103), "s3", "3", "common", "2013-01-01", NO_PRICES]);
  });

  it("keeps each printing's Cardmarket and TCGplayer prices in minor units, by finish", async () => {
    const { catalog } = await buildCatalog(
      lines(
        card(1, {
          prices: {
            usd: "0.30",
            usd_foil: "1.5",
            usd_etched: null,
            eur: "0.25",
            eur_foil: null,
            eur_etched: "12",
            tix: "0.01",
          },
        }),
        card(2, { prices: { usd: null, eur: "not a price" } }),
      ),
    );
    const [, , , printings] = catalog.cards[0]!;
    expect(printings.map((p) => p[5])).toEqual([NO_PRICES, [25, null, 1200, 30, 150, null]]);
  });

  it("defaults to the newest regular printing of the artwork with the most regular printings (mtg-i1y.45)", async () => {
    // Art A: 2 regular printings (s1, s2) plus a promo. Art B: 1 regular (s4, newest overall).
    const { catalog } = await buildCatalog(
      lines(
        card(1),
        card(2),
        card(3, { promo: true }),
        card(5, { set_type: "promo" }),
        card(4, { illustration_id: ART_B }),
      ),
    );
    const [, , chosen, printings] = catalog.cards[0]!;
    expect(printings[chosen]?.[1]).toBe("s2");
  });

  it("breaks a tie in favour of the older artwork", async () => {
    const { catalog } = await buildCatalog(
      lines(
        card(1, { illustration_id: ART_B }),
        card(2),
        card(3, { illustration_id: ART_B }),
        card(4),
      ),
    );
    const [, , chosen, printings] = catalog.cards[0]!;
    // Both artworks have two; art B first appeared in s1, before art A (s2): its newest is s3.
    expect(printings[chosen]?.[1]).toBe("s3");
  });

  it("falls back to the newest printing when a card has only promos", async () => {
    const { catalog } = await buildCatalog(
      lines(card(1, { promo: true }), card(2, { promo: true })),
    );
    const [, , chosen, printings] = catalog.cards[0]!;
    expect(printings[chosen]?.[1]).toBe("s2");
  });

  it("takes the oracle and illustration ids from the front face when the card has none", async () => {
    const { catalog } = await buildCatalog(
      lines(
        card(1, {
          oracle_id: undefined,
          illustration_id: undefined,
          name: "Delver of Secrets // Insectile Aberration",
          card_faces: [{ oracle_id: uuid(2), illustration_id: ART_B }, { illustration_id: ART_A }],
        }),
      ),
    );
    expect(catalog.cards[0]?.[0]).toBe(uuid(2));
  });

  it("sorts cards by name and orders same-day printings by set, then collector number", async () => {
    const counterspell = uuid(3);
    const { catalog } = await buildCatalog(
      lines(
        card(1, { oracle_id: counterspell, name: "Counterspell" }),
        card(2, { set: "abc", collector_number: "10" }),
        card(3, { set: "abc", collector_number: "2", released_at: "2012-01-01" }),
      ),
    );
    expect(catalog.cards.map((c) => c[1])).toEqual(["Counterspell", "Lightning Bolt"]);
    expect(catalog.cards[1]?.[3].map((p) => p[2])).toEqual(["2", "10"]);
  });

  it("counts lines that are not valid cards and skips blank ones", async () => {
    const { catalog, invalid } = await buildCatalog([
      "",
      "{not json",
      JSON.stringify({ object: "card", id: "nope" }),
      ...lines(card(1)),
    ]);
    expect(invalid).toBe(2);
    expect(catalog.cards).toHaveLength(1);
  });

  it("reads lines as they arrive", async () => {
    async function* stream() {
      for (const line of lines(card(1), card(2))) yield await Promise.resolve(line);
    }
    expect((await buildCatalog(stream())).catalog.cards[0]?.[3]).toHaveLength(2);
  });
});

describe("what a card does in a deck (tracers G4 and G5)", () => {
  const rulesOf = async (overrides: Record<string, unknown>, tagged: Tagged) =>
    (await buildAt(lines(card(1, overrides)), PRICES_AT, tagged)).catalog.cards[0]![4];
  const on = (...lists: CardTag[]): Tagged =>
    Object.fromEntries(lists.map((list) => [list, new Set([BOLT])]));

  it("keeps Scryfall's Game Changers", async () => {
    expect((await rulesOf({ game_changer: true }, {})).gameChanger).toBe(true);
    expect(await rulesOf({ game_changer: false }, {})).not.toHaveProperty("gameChanger");
    expect(await rulesOf({}, {})).not.toHaveProperty("gameChanger");
  });

  it("tags a card with the lists it is on, in a fixed order", async () => {
    expect((await rulesOf({}, on("tutor", "removal", "draw"))).tags).toEqual([
      "draw",
      "removal",
      "tutor",
    ]);
    expect(await rulesOf({}, on())).not.toHaveProperty("tags");
    // Another card's lists are not this one's.
    expect(await rulesOf({}, { ramp: new Set([uuid(2)]) })).not.toHaveProperty("tags");
  });

  it("calls fast mana what Scryfall lists as a permanent fast mana Game Changer, a land too", async () => {
    const land = { type_line: "Legendary Land", cmc: 0, game_changer: true };
    expect(await rulesOf(land, on("fast-mana"))).toMatchObject({
      gameChanger: true,
      tags: ["fast-mana"],
    });
    // Ramp alone is not fast mana, however cheap.
    expect((await rulesOf({ cmc: 1 }, on("ramp"))).tags).toEqual(["ramp"]);
  });
});

describe("deck-building facts (tracer 8b)", () => {
  const rulesOf = async (...overrides: Record<string, unknown>[]) => {
    const records = overrides.map((o, n) =>
      card(n + 1, { oracle_id: uuid(500 + n), name: `Card ${n}`, oracle_text: "", ...o }),
    );
    const { catalog } = await buildCatalog(lines(...records));
    return overrides.map((_, n) => catalog.cards.find((c) => c[0] === uuid(500 + n))![4]);
  };
  const one = async (o: Record<string, unknown>) => (await rulesOf(o))[0]!;

  it("keeps colours in WUBRG order, types, mana value and legality in each format, never rules text", async () => {
    const rules = await one({
      color_identity: ["R", "U", "W"],
      type_line: "Sorcery",
      cmc: 3,
      legalities: { ...LEGALITIES, commander: "banned", vintage: "restricted" },
      oracle_text: "Draw two cards.",
    });
    expect(rules).toEqual({
      identity: "WUR",
      typeLine: "Sorcery",
      manaValue: 3,
      commander: "banned",
      legalities: "nnllrll",
    });
  });

  it("uses a double-faced card's front face, and both halves of a split card", async () => {
    const faces = [
      { type_line: "Legendary Creature — Human", oracle_text: "", cmc: 2 },
      { type_line: "Legendary Planeswalker — Jace", oracle_text: "" },
    ];
    const type_line = "Legendary Creature — Human // Legendary Planeswalker — Jace";
    const front = await one({
      layout: "transform",
      type_line,
      oracle_text: undefined,
      card_faces: faces,
    });
    expect(front).toMatchObject({ typeLine: "Legendary Creature — Human", canCommand: true });
    const split = await one({ layout: "split", type_line: "Instant // Sorcery" });
    expect(split.typeLine).toBe("Instant // Sorcery");
  });

  it("knows a companion by its ability, not by a card that mentions one", async () => {
    const [lurrus, mention] = await rulesOf(
      { oracle_text: "Companion — Each permanent card in your starting deck…\nLifelink" },
      { oracle_text: "Doctor's companion (You can have two commanders…)" },
    );
    expect(lurrus?.companion).toBe(true);
    expect(mention).not.toHaveProperty("companion");
  });

  it("knows who can be a commander", async () => {
    const can = await rulesOf(
      { type_line: "Legendary Creature — Goblin" },
      {
        type_line: "Legendary Planeswalker — Teferi",
        oracle_text: "Teferi can be your commander.",
      },
      { type_line: "Legendary Artifact — Vehicle", power: "5" },
      { type_line: "Creature — Goblin" },
      { type_line: "Legendary Planeswalker — Jace" },
      { type_line: "Legendary Artifact" },
    );
    expect(can.map((r) => r.canCommand ?? false)).toEqual([true, true, true, false, false, false]);
  });

  it("reads copy limits: basics and 'any number' have none, others name a number", async () => {
    const limits = await rulesOf(
      { type_line: "Basic Snow Land — Island" },
      { oracle_text: "A deck can have any number of cards named Relentless Rats." },
      { oracle_text: "Deathtouch\nA deck can have up to nine cards named Nazgûl." },
      {},
    );
    expect(limits.map((r) => r.maxCopies)).toEqual([null, null, 9, undefined]);
  });

  it("reads which commanders pair up, naming partners by oracle id", async () => {
    const [partner, friends, pir, toothy, chooser, background, doctor, companion] = await rulesOf(
      { oracle_text: "Flying\nPartner (You can have two commanders if both have partner.)" },
      { oracle_text: "Partner—Friends forever (You can have two commanders…)" },
      { name: "Pir", oracle_text: "Partner with Toothy (When this creature enters, …)" },
      { name: "Toothy", oracle_text: "Partner with Pir (When this creature enters, …)" },
      { oracle_text: "Choose a Background (You can have a Background as a second commander.)" },
      { type_line: "Legendary Enchantment — Background" },
      { type_line: "Legendary Creature — Time Lord Doctor" },
      { oracle_text: "Doctor's companion (You can have two commanders…)" },
    );
    expect(partner?.pairings).toEqual([{ as: "partner", with: "partner" }]);
    expect(friends?.pairings?.[0]?.as).toBe("partner—friends forever");
    expect(pir?.pairings).toEqual([{ as: uuid(502), with: uuid(503) }]);
    expect(toothy?.pairings).toEqual([{ as: uuid(503), with: uuid(502) }]);
    expect(chooser?.pairings?.[0]?.with).toBe(background?.pairings?.[0]?.as);
    expect(doctor?.pairings?.[0]?.with).toBe(companion?.pairings?.[0]?.as);
  });

  it("gives Rulebreaker and colour-choosing commanders their allowances, and reports unknown ones", async () => {
    const whtz = "73ba7ed0-0f08-4ba4-9f51-42c48f1b62ea";
    const { catalog, unknownRulebreakers } = await buildCatalog(
      lines(
        card(1, { oracle_id: whtz, name: "Whtz", oracle_text: "Rulebreaker — No maximum." }),
        card(2, { oracle_id: uuid(2), name: "New One", oracle_text: "Rulebreaker — Odd." }),
      ),
    );
    expect(catalog.cards.find((c) => c[0] === whtz)?.[4].anyDeckSize).toBe(true);
    expect(unknownRulebreakers).toEqual(["New One"]);
    const piper = await one({
      oracle_text: "If Piper is your commander, choose a color before the game begins.",
    });
    expect(piper.allows).toEqual([{ cards: [{ types: [] }], colours: "one-more" }]);
  });
});
