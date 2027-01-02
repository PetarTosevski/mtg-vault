import { makeTest, signedInAs } from "@mtg/backend/testing";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { loadDeckThroughServer, loadPreconsThroughServer } from "./convex-deck-links.ts";

const ID = "OqUd1vrIRD--RJGH4ZfedQ";
/** What the app reads of a card in ManaBox's answer of 2026-12-27. */
const card = {
  collectorNumber: "410",
  scryfallId: "46ca0b66-a000-4483-b916-f5b89e710244",
  name: "Sol Ring",
  quantity: 1,
  boardCategory: 0,
  variant: 0,
  proxy: false,
  setId: "cmm",
};
const deck = { id: "x", name: "Rings", cards: [{ ...card, cvId: 90527, cardPricing: {} }] };
const asked = vi.fn<(url: string, init?: RequestInit) => Promise<Response>>();
const code = (name: string) => expect.objectContaining({ code: name }) as Error;

beforeEach(() => {
  asked.mockReset();
  asked.mockImplementation(() => Promise.resolve(Response.json(deck)));
  vi.stubGlobal("fetch", asked);
  vi.spyOn(console, "warn").mockImplementation(() => undefined);
});
afterEach(() => {
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});

describe("loadDeckThroughServer", () => {
  it("asks ManaBox once, by name, and passes on only what the app reads", async () => {
    const { as } = await signedInAs(makeTest());
    expect(await loadDeckThroughServer(as, "manabox", ID)).toEqual({
      name: "Rings",
      cards: [card],
    });
    expect(asked).toHaveBeenCalledTimes(1);
    const [url, init] = asked.mock.calls[0]!;
    expect(url).toBe(`https://cloud.manabox.app/decks/${ID}`);
    expect(new Headers(init?.headers).get("User-Agent")).toMatch(/^MTGVault\//);
  });

  it("asks Archidekt for a numbered deck, and passes on only what the app reads", async () => {
    const { as } = await signedInAs(makeTest());
    const printing = {
      uid: card.scryfallId,
      collectorNumber: "410",
      edition: { editioncode: "cmm" },
      oracleCard: { name: "Sol Ring" },
    };
    const line = { quantity: 1, modifier: "Foil", categories: ["Ramp"], card: printing };
    const rings = {
      name: "Rings",
      categories: [{ name: "Ramp", includedInDeck: true }],
      cards: [line],
      customCards: [],
    };
    asked.mockResolvedValueOnce(
      Response.json({
        ...rings,
        owner: { username: "someone" },
        cards: [{ ...line, card: { ...printing, prices: {} } }],
      }),
    );
    expect(await loadDeckThroughServer(as, "archidekt", "123")).toEqual(rings);
    expect(asked.mock.calls.map(([url]) => url)).toEqual(["https://archidekt.com/api/decks/123/"]);
    for (const id of ["", "12a", "1/../2", "1?x=1", "1\n"])
      await expect(loadDeckThroughServer(as, "archidekt", id)).rejects.toThrow(
        code("DECK_LINK_NOT_FOUND"),
      );
    expect(asked).toHaveBeenCalledTimes(1);
  });

  it("asks nothing for someone signed out, or for what is no deck id", async () => {
    const t = makeTest();
    await expect(loadDeckThroughServer(t, "manabox", ID)).rejects.toThrow(code("SIGNED_OUT"));
    const { as } = await signedInAs(t);
    for (const id of ["", "../users/me-1", "https://example.com", `${ID}?x=1`, `${ID}\n`])
      await expect(loadDeckThroughServer(as, "manabox", id)).rejects.toThrow(
        code("DECK_LINK_NOT_FOUND"),
      );
    expect(asked).not.toHaveBeenCalled();
  });

  it("says what went wrong at the site", async () => {
    const { as } = await signedInAs(makeTest());
    const cases: [() => Promise<Response>, string][] = [
      [() => Promise.resolve(new Response("", { status: 404 })), "DECK_LINK_NOT_FOUND"],
      [() => Promise.resolve(new Response("", { status: 503 })), "DECK_SITE_NOT_ANSWERING"],
      [() => Promise.reject(new TypeError("no network")), "DECK_SITE_NOT_ANSWERING"],
      [() => Promise.resolve(new Response("<html>")), "DECK_LINK_UNREADABLE"],
      [() => Promise.resolve(Response.json({ cards: "none" })), "DECK_LINK_UNREADABLE"],
    ];
    for (const [answer, expected] of cases) {
      asked.mockImplementationOnce(answer);
      await expect(loadDeckThroughServer(as, "manabox", ID)).rejects.toThrow(code(expected));
    }
  });

  it("limits each account, not everyone together", async () => {
    const t = makeTest();
    const [mine, theirs] = [await signedInAs(t), await signedInAs(t)];
    for (let i = 0; i < 10; i++) await loadDeckThroughServer(mine.as, "manabox", ID);
    await expect(loadDeckThroughServer(mine.as, "manabox", ID)).rejects.toThrow(
      code("DECK_LINK_RATE_LIMITED"),
    );
    expect(asked).toHaveBeenCalledTimes(10);
    await expect(loadDeckThroughServer(theirs.as, "manabox", ID)).resolves.toBeDefined();
  });

  it("asks MTGJSON for a preconstructed product's cards, and passes on only what the app reads", async () => {
    const { as } = await signedInAs(makeTest());
    const ring = {
      name: "Sol Ring",
      count: 1,
      isFoil: true,
      finishes: ["nonfoil", "foil"],
      setCode: "FIC",
      number: "357",
      identifiers: { scryfallId: card.scryfallId },
    };
    const data = { name: "Revival Trance", type: "Commander Deck", mainBoard: [ring] };
    asked.mockImplementation(() =>
      Promise.resolve(
        Response.json({
          meta: { date: "2027-01-01" },
          data: {
            ...data,
            code: "FIC",
            mainBoard: [
              { ...ring, text: "{T}: Add {C}{C}.", identifiers: { ...ring.identifiers, x: "1" } },
            ],
          },
        }),
      ),
    );
    expect(await loadDeckThroughServer(as, "mtgjson", "DandânDeck_SLD")).toEqual({ data });
    expect(asked.mock.calls.map(([url]) => url)).toEqual([
      "https://mtgjson.com/api/v5/decks/Dand%C3%A2nDeck_SLD.json",
    ]);
    for (const id of ["", "../DeckList", "a/b", "a.json", "a b"])
      await expect(loadDeckThroughServer(as, "mtgjson", id)).rejects.toThrow(
        code("DECK_LINK_NOT_FOUND"),
      );
    expect(asked).toHaveBeenCalledTimes(1);
    // Picking one product after another is not held to a pasted link's ten.
    for (let i = 0; i < 20; i++) await loadDeckThroughServer(as, "mtgjson", "A_B");
  });

  it("loads the preconstructed products there are", async () => {
    const t = makeTest();
    const list = { data: [{ fileName: "A_B", name: "A", type: "Commander Deck", code: "B" }] };
    asked.mockResolvedValue(Response.json(list));
    await expect(loadPreconsThroughServer(t)).rejects.toThrow(code("SIGNED_OUT"));
    const { as } = await signedInAs(t);
    expect(await loadPreconsThroughServer(as)).toEqual({
      schemaVersion: 1,
      precons: [["A_B", "A", "Commander Deck", "B", ""]],
    });
    const other = await signedInAs(makeTest());
    asked.mockResolvedValue(new Response("", { status: 500 }));
    await expect(loadPreconsThroughServer(other.as)).rejects.toThrow(
      code("DECK_SITE_NOT_ANSWERING"),
    );
  });
});
