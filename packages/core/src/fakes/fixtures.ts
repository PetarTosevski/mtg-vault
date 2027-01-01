import { CardPrinting, CardRules, CardText, TwoCardCombo } from "@mtg/protocol";
import type { PriceSnapshot } from "@mtg/protocol";

/** When the fixture prices were taken. */
export const FIXTURE_PRICES_AT = "2026-12-14T22:06:57.193+00:00";

/** A made-up fixture price (real prices change daily): Cardmarket in euros, TCGplayer in dollars. */
function price(source: PriceSnapshot["source"], finish: PriceSnapshot["finish"], amount: number) {
  const currency = source === "cardmarket" ? "EUR" : "USD";
  return { amount, currency, source, finish, at: FIXTURE_PRICES_AT };
}

/**
 * Hand-picked printings (ids from Scryfall, rule Q3). No card text or art
 * (rule S4). The first printing listed for a card is its default in
 * `FixtureCatalog`; Lightning Bolt has two printings, for "more printings".
 * Prices are made up: Sol Ring and both Bolts have non-foil prices (the M10
 * Bolt is the cheaper reprint), Counterspell only foil (Cardmarket) and etched
 * (TCGplayer) ones, the others none. Chandra can lead an Oathbreaker deck and
 * Lurrus is a companion.
 */
export const fixturePrintings: readonly CardPrinting[] = [
  {
    id: "46ca0b66-a000-4483-b916-f5b89e710244",
    oracleId: "6ad8011d-3471-4369-9d68-b264cc027487",
    name: "Sol Ring",
    set: "cmm",
    collectorNumber: "410",
    rarity: "uncommon",
    releasedAt: "2023-08-04",
    prices: [
      price("cardmarket", "nonfoil", 150),
      price("cardmarket", "foil", 420),
      price("tcgplayer", "nonfoil", 199),
    ],
  },
  {
    id: "d573ef03-4730-45aa-93dd-e45ac1dbaf4a",
    oracleId: "4457ed35-7c10-48c8-9776-456485fdf070",
    name: "Lightning Bolt",
    set: "lea",
    collectorNumber: "161",
    rarity: "common",
    releasedAt: "1993-08-05",
    prices: [price("cardmarket", "nonfoil", 85000), price("tcgplayer", "nonfoil", 120000)],
  },
  {
    id: "1920dae4-fb92-4f19-ae4b-eb3276b8dac7",
    oracleId: "cc187110-1148-4090-bbb8-e205694a39f5",
    name: "Counterspell",
    set: "mh2",
    collectorNumber: "267",
    rarity: "uncommon",
    releasedAt: "2021-06-18",
    prices: [price("cardmarket", "foil", 1250), price("tcgplayer", "etched", 1100)],
  },
  {
    id: "435589bb-27c6-4a6d-9d63-394d5092b9d8",
    oracleId: "4457ed35-7c10-48c8-9776-456485fdf070",
    name: "Lightning Bolt",
    set: "m10",
    collectorNumber: "146",
    rarity: "common",
    releasedAt: "2009-07-17",
    prices: [price("cardmarket", "nonfoil", 120), price("tcgplayer", "nonfoil", 95)],
  },
  {
    id: "824b2d73-2151-4e5e-9f05-8f63e2bdcaa9",
    oracleId: "68418069-f615-40ef-ae0d-764192acae00",
    name: "Krenko, Mob Boss",
    set: "fdn",
    collectorNumber: "204",
    rarity: "rare",
    releasedAt: "2024-11-15",
  },
  {
    id: "ff8086cd-b868-4f4e-823e-2635ad7ebc07",
    oracleId: "12cc800c-c7be-4811-8207-fd01a99cc892",
    name: "Chandra, Torch of Defiance",
    set: "kld",
    collectorNumber: "110",
    rarity: "mythic",
    releasedAt: "2016-09-30",
  },
  {
    id: "5ad36fb2-c44e-4085-ba0d-54277841ad3a",
    oracleId: "3bc757c1-3adb-4321-8832-8e1cc9e687f7",
    name: "Lurrus of the Dream-Den",
    set: "iko",
    collectorNumber: "226",
    rarity: "rare",
    releasedAt: "2020-04-24",
  },
].map((printing) => CardPrinting.parse(printing));

/** Deck-building facts of the fixture cards, as Scryfall lists them. */
export const fixtureRules: readonly CardRules[] = [
  {
    oracleId: "6ad8011d-3471-4369-9d68-b264cc027487",
    identity: "",
    typeLine: "Artifact",
    manaValue: 1,
    commander: "legal",
    legalities: "nnnbrnb",
    tags: ["ramp"],
  },
  {
    oracleId: "4457ed35-7c10-48c8-9776-456485fdf070",
    identity: "R",
    typeLine: "Instant",
    manaValue: 1,
    commander: "legal",
    legalities: "nnlllll",
    tags: ["removal"],
  },
  {
    oracleId: "cc187110-1148-4090-bbb8-e205694a39f5",
    identity: "U",
    typeLine: "Instant",
    manaValue: 2,
    commander: "legal",
    legalities: "nnlllll",
    tags: ["counterspell"],
  },
  {
    oracleId: "68418069-f615-40ef-ae0d-764192acae00",
    identity: "R",
    typeLine: "Legendary Creature — Goblin Warrior",
    manaValue: 4,
    commander: "legal",
    legalities: "lllllnl",
    canCommand: true,
  },
  {
    oracleId: "12cc800c-c7be-4811-8207-fd01a99cc892",
    identity: "R",
    typeLine: "Legendary Planeswalker — Chandra",
    manaValue: 4,
    commander: "legal",
    legalities: "lllllnl",
  },
  {
    oracleId: "3bc757c1-3adb-4321-8832-8e1cc9e687f7",
    identity: "WB",
    typeLine: "Legendary Creature — Cat Nightmare",
    manaValue: 3,
    commander: "legal",
    legalities: "nbbblnl",
    canCommand: true,
    companion: true,
  },
].map((rules) => CardRules.parse(rules));

/**
 * What a search asks about the fixture cards, by oracle id. Costs, colours and
 * numbers are the cards' own; the rules text is made up, short and only near
 * the real thing (rule S4).
 */
export const fixtureTexts: ReadonlyMap<string, CardText> = new Map(
  Object.entries({
    "6ad8011d-3471-4369-9d68-b264cc027487": {
      manaCost: "{1}",
      colours: "",
      text: "Tap this for two colourless mana.",
    },
    "4457ed35-7c10-48c8-9776-456485fdf070": {
      manaCost: "{R}",
      colours: "R",
      text: "Deal three damage to any target.",
    },
    "cc187110-1148-4090-bbb8-e205694a39f5": {
      manaCost: "{U}{U}",
      colours: "U",
      text: "Counter a spell.",
    },
    "68418069-f615-40ef-ae0d-764192acae00": {
      manaCost: "{2}{R}{R}",
      colours: "R",
      text: "Tap this to make a Goblin for each Goblin you control.",
      power: "3",
      toughness: "3",
    },
    "12cc800c-c7be-4811-8207-fd01a99cc892": {
      manaCost: "{2}{R}{R}",
      colours: "R",
      text: "Exile the top card of your library; you may cast it.",
      loyalty: "4",
    },
    "3bc757c1-3adb-4321-8832-8e1cc9e687f7": {
      manaCost: "{1}{W/B}{W/B}",
      colours: "WB",
      text: "Companion. Lifelink. Cast a small permanent from your graveyard each turn.",
      power: "3",
      toughness: "2",
      keywords: ["Companion", "Lifelink"],
    },
  }).map(([oracleId, text]) => [oracleId, CardText.parse(text)]),
);

/**
 * Made-up two-card combos of the fixture cards (tracer C1): Sol Ring with
 * Lightning Bolt, which fits any bracket, and Krenko with Counterspell only
 * when Krenko leads the deck, which fits none below 4.
 */
export const fixtureCombos: readonly TwoCardCombo[] = [
  {
    id: "fixture-1",
    cards: ["6ad8011d-3471-4369-9d68-b264cc027487", "4457ed35-7c10-48c8-9776-456485fdf070"],
    results: ["Infinite colorless mana", "Infinite damage"],
    bracket: 1,
  },
  {
    id: "fixture-2",
    cards: ["68418069-f615-40ef-ae0d-764192acae00", "cc187110-1148-4090-bbb8-e205694a39f5"],
    commander: "68418069-f615-40ef-ae0d-764192acae00",
    results: ["Infinite creature tokens"],
    bracket: 4,
  },
].map((combo) => TwoCardCombo.parse(combo));
