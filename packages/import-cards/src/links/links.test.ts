import { describe, expect, it } from "vitest";
import { deckLinkIn } from "./index.ts";

const ID = "9a446e57-cf41-43dc-a8df-b73be700926d";
const SHARE = "OqUd1vrIRD--RJGH4ZfedQ";
const ADDRESS = `https://api.scryfall.com/decks/${ID}/export/json`;

/** One line of a deck, shaped as Scryfall's answer of 2026-12-27. */
const entry = (raw_text: string, card: object | null, more: object = {}) => ({
  object: "deck_entry",
  count: Number(/^\d+/.exec(raw_text)?.[0] ?? 1),
  raw_text,
  found: card !== null,
  printing_specified: card !== null,
  finish: card === null ? false : "nonfoil",
  card_digest: card,
  ...more,
});
const ring = {
  id: "46ca0b66-a000-4483-b916-f5b89e710244",
  oracle_id: "6ad8011d-3471-4369-9d68-b264cc027487",
  name: "Sol Ring",
  set: "cmm",
  collector_number: "410",
};
const deck = (entries: object) => ({ object: "deck", id: ID, name: "Artifacts", entries });

function read(answer: unknown, url = `https://scryfall.com/@someone/decks/${ID}`) {
  const link = deckLinkIn(url);
  if (link?.kind !== "open") throw new Error("not an open link");
  return link.read(answer);
}

describe("deckLinkIn", () => {
  it.each([
    `https://scryfall.com/@someone/decks/${ID}`,
    `  scryfall.com/@someone/decks/${ID.toUpperCase()}/?as=visual&with=usd#top\n`,
    `http://www.scryfall.com/@some-one/decks/${ID}`,
  ])("asks Scryfall for the deck in %s", (text) => {
    expect(deckLinkIn(text)).toMatchObject({
      kind: "open",
      site: "Scryfall",
      source: { from: "site", address: ADDRESS },
    });
  });

  it.each([`https://manabox.app/decks/${SHARE}`, `www.manabox.app/decks/${SHARE}/?source=share`])(
    "asks our server for the ManaBox deck in %s",
    (text) => {
      expect(deckLinkIn(text)).toMatchObject({
        kind: "open",
        site: "ManaBox",
        source: { from: "server", site: "manabox", id: SHARE },
      });
    },
  );

  it.each([
    "https://archidekt.com/decks/123/burn_%26_co",
    "www.archidekt.com/decks/123",
    "https://archidekt.com/decks/123/?view=text#top",
  ])("asks our server for the Archidekt deck in %s", (text) => {
    expect(deckLinkIn(text)).toMatchObject({
      kind: "open",
      site: "Archidekt",
      source: { from: "server", site: "archidekt", id: "123" },
    });
  });

  it("knows Moxfield does not allow it", () => {
    expect(deckLinkIn("https://moxfield.com/decks/abc_DEF-1")).toEqual({
      kind: "closed",
      site: "Moxfield",
    });
  });

  it.each([
    "https://example.com/decks/1",
    "https://scryfall.com/card/cmm/410/sol-ring",
    `https://scryfall.com.evil.example/@a/decks/${ID}`,
    `https://user@scryfall.com/@a/decks/${ID}`,
    `https://manabox.app/decks/${SHARE}/extra`,
    `https://user@manabox.app/decks/${SHARE}`,
    "https://archidekt.com/decks/burn",
    "https://archidekt.com/api/decks/123/cards/1",
    "https://user@archidekt.com/decks/123",
    "https://",
  ])("does not load %s", (text) => {
    expect(deckLinkIn(text)?.kind ?? "list").not.toBe("open");
  });

  it.each(["", "Fire/Ice", "Fireball", "4 Lightning Bolt\n1 Sol Ring", "1 Sol Ring https://x.y/z"])(
    "leaves the list %j alone",
    (text) => {
      expect(deckLinkIn(text)).toBeNull();
    },
  );
});

describe("a Scryfall deck", () => {
  it("keeps the chosen printing, its finish, the count and the sections", () => {
    const { rows, unread, deckName, kind } = read(
      deck({
        commanders: [entry("1 Sol Ring", ring, { finish: "foil" })],
        nonlands: [entry("3 Sol Ring", ring, { printing_specified: false })],
        columna: [entry("1 Sol Ring", ring)],
        sideboard: [entry("2 Sol Ring", ring, { finish: "etched" })],
        companion: [entry("1 Sol Ring", ring)],
        maybeboard: [entry("1 Sol Ring", ring)],
        outside: [entry("1 Sol Ring", ring)],
      }),
    );
    expect({ kind, deckName, unread }).toEqual({ kind: "deck", deckName: "Artifacts", unread: [] });
    expect(rows.map((r) => [r.line, r.count, r.part, r.attributes.finish])).toEqual([
      [1, 1, "commander", "foil"],
      [2, 3, "main", "nonfoil"],
      [3, 1, "main", "nonfoil"],
      [4, 2, "side", "etched"],
      [5, 1, "side", "nonfoil"],
      [6, 1, "maybe", "nonfoil"],
      [7, 1, "maybe", "nonfoil"],
    ]);
    expect(rows[0]).toMatchObject({ printingId: ring.id, set: "cmm", collectorNumber: "410" });
    expect(rows[1]).toMatchObject({ printingId: null, set: null, collectorNumber: null });
  });

  it("skips empty lines and keeps the ones Scryfall does not know for review", () => {
    const { rows, unread } = read(
      deck({
        columna: [
          entry("", null),
          entry("2 Lightning Blot", null),
          entry("0 Sol Ring", ring),
          entry("1 Sol Ring", ring, { finish: "glossy" }),
        ],
      }),
    );
    expect(rows).toHaveLength(1);
    expect(rows[0]).toMatchObject({ line: 1, count: 2, name: "Lightning Blot", printingId: null });
    expect(unread).toEqual([
      { line: 2, text: "0 Sol Ring", problem: "bad-count" },
      { line: 3, text: "1 Sol Ring", problem: "unreadable" },
    ]);
  });

  it("refuses an answer that is no deck", () => {
    for (const answer of [null, "hello", { object: "error" }, deck({ main: "none" })])
      expect(() => read(answer)).toThrow(
        expect.objectContaining({ code: "DECK_LINK_UNREADABLE" }) as Error,
      );
  });
});

describe("a ManaBox deck", () => {
  const url = `https://manabox.app/decks/${SHARE}`;
  /** One card, shaped as ManaBox's answer of 2026-12-27. */
  const card = (more: object = {}) => ({
    name: "Sol Ring",
    quantity: 1,
    scryfallId: ring.id,
    setId: "cmm",
    collectorNumber: "410",
    boardCategory: 0,
    variant: 0,
    proxy: false,
    ...more,
  });

  it("keeps the printing, foil, count and board of each card", () => {
    const { rows, unread, deckName } = read(
      {
        name: " Party Time ",
        cards: [
          card({ quantity: 3 }),
          card({ boardCategory: 1 }),
          card({ boardCategory: 2, variant: 1 }),
          card({ boardCategory: 3 }),
        ],
      },
      url,
    );
    expect({ deckName, unread }).toEqual({ deckName: "Party Time", unread: [] });
    expect(rows.map((r) => [r.line, r.count, r.part, r.attributes.finish])).toEqual([
      [1, 3, "main", "nonfoil"],
      [2, 1, "side", "nonfoil"],
      [3, 1, "commander", "foil"],
      [4, 1, "maybe", "nonfoil"],
    ]);
    expect(rows[0]).toMatchObject({ printingId: ring.id, set: "cmm", collectorNumber: "410" });
  });

  it("lists what it can't be sure of instead of guessing", () => {
    const cards = [
      card({ proxy: true }),
      card({ variant: 2 }),
      card({ boardCategory: 9 }),
      card({ quantity: 0 }),
    ];
    const { rows, unread } = read({ name: "", cards }, url);
    expect(rows).toEqual([]);
    expect(unread.map(({ line, problem }) => [line, problem])).toEqual([
      [1, "proxy"],
      [2, "bad-value"],
      [3, "unreadable"],
      [4, "bad-count"],
    ]);
    expect(unread[1]?.text).toBe("1 Sol Ring (CMM) 410");
  });

  it("refuses an answer that is no deck", () => {
    expect(() => read({ error: "Deck not found" }, url)).toThrow(
      expect.objectContaining({ code: "DECK_LINK_UNREADABLE" }) as Error,
    );
  });
});

describe("an Archidekt deck", () => {
  const url = "https://archidekt.com/decks/123/rings";
  /** One card, shaped as Archidekt's answer of 2026-12-27. */
  const card = (categories: string[] | null, more: object = {}) => ({
    quantity: 1,
    modifier: "Normal",
    categories,
    card: {
      uid: ring.id,
      collectorNumber: "410",
      edition: { editioncode: "cmm" },
      oracleCard: { name: "Sol Ring" },
    },
    ...more,
  });
  const answer = (cards: object[], more: object = {}) => ({
    name: " Rings ",
    categories: [
      { name: "Commander", includedInDeck: true },
      { name: "Ramp", includedInDeck: true },
      { name: "Sideboard", includedInDeck: true },
      { name: "Maybeboard", includedInDeck: false },
      { name: "Too pricey", includedInDeck: false },
    ],
    cards,
    customCards: [],
    ...more,
  });

  it("keeps the printing, finish, count and first category of each card", () => {
    const { rows, unread, deckName } = read(
      answer([
        card(["Commander"], { modifier: "Foil" }),
        card(["Ramp", "Sideboard"], { quantity: 3 }),
        card(["Sideboard", "Ramp"], { modifier: "Etched" }),
        card(["Maybeboard"]),
        card(["Too pricey"]),
        card([]),
        card(null),
      ]),
      url,
    );
    expect({ deckName, unread }).toEqual({ deckName: "Rings", unread: [] });
    expect(rows.map((r) => [r.line, r.count, r.part, r.attributes.finish])).toEqual([
      [1, 1, "commander", "foil"],
      [2, 3, "main", "nonfoil"],
      [3, 1, "side", "etched"],
      [4, 1, "maybe", "nonfoil"],
      [5, 1, "maybe", "nonfoil"],
      [6, 1, "main", "nonfoil"],
      [7, 1, "main", "nonfoil"],
    ]);
    expect(rows[0]).toMatchObject({ printingId: ring.id, set: "cmm", collectorNumber: "410" });
  });

  it("lists what it can't be sure of instead of guessing", () => {
    const cards = [card(["Ramp"], { modifier: "Glossy" }), card(["Ramp"], { quantity: 0 })];
    const { rows, unread } = read(answer(cards, { customCards: [{ id: 1 }] }), url);
    expect(rows).toEqual([]);
    expect(unread).toEqual([
      { line: 1, text: "1 Sol Ring (CMM) 410", problem: "bad-value" },
      { line: 2, text: "0 Sol Ring (CMM) 410", problem: "bad-count" },
      { line: 3, text: "Custom card", problem: "unreadable" },
    ]);
  });

  it("refuses an answer that is no deck", () => {
    expect(() => read({ error: "Deck not found." }, url)).toThrow(
      expect.objectContaining({ code: "DECK_LINK_UNREADABLE" }) as Error,
    );
  });
});
