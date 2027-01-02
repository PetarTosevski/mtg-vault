import { PreconList } from "@mtg/protocol";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { api, internal } from "../convex/_generated/api";
import { makeTest, signedInAs } from "./setup";

/** Two entries of MTGJSON's DeckList.json of 2027-01-01, and one whose file name is no id. */
const LIST = {
  meta: { date: "2027-01-01" },
  data: [
    {
      code: "FIC",
      fileName: "RevivalTranceFinalFantasyVi_FIC",
      name: "Revival Trance (FINAL FANTASY VI)",
      releaseDate: "2025-06-13",
      source: "https://magic.wizards.com/",
      type: "Commander Deck",
    },
    {
      code: "SLD",
      fileName: "DandânDeck_SLD",
      name: "Dandân Deck",
      releaseDate: null,
      type: "Dandan Deck",
    },
    { code: "X", fileName: "../secret", name: "Not a file", releaseDate: null, type: "Box Set" },
  ],
};
const asked = vi.fn<(url: string, init?: RequestInit) => Promise<Response>>();

beforeEach(() => {
  asked.mockReset();
  asked.mockImplementation(() => Promise.resolve(Response.json(LIST)));
  vi.stubGlobal("fetch", asked);
  vi.spyOn(console, "warn").mockImplementation(() => undefined);
});
afterEach(() => {
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});

describe("the preconstructed products (decision mtg-i1y.116)", () => {
  it("reads MTGJSON's list by name, keeps what the app shows, and serves it without asking again", async () => {
    const t = makeTest();
    await t.action(internal.precons.refresh, {});
    const [url, init] = asked.mock.calls[0]!;
    expect(url).toBe("https://mtgjson.com/api/v5/DeckList.json");
    expect(new Headers(init?.headers).get("User-Agent")).toMatch(/^MTGVault\//);

    const { as } = await signedInAs(t);
    const list = PreconList.parse(JSON.parse(await as.action(api.precons.current, {})));
    expect(list.precons).toEqual([
      [
        "RevivalTranceFinalFantasyVi_FIC",
        "Revival Trance (FINAL FANTASY VI)",
        "Commander Deck",
        "FIC",
        "2025-06-13",
      ],
      ["DandânDeck_SLD", "Dandân Deck", "Dandan Deck", "SLD", ""],
    ]);
    expect(asked).toHaveBeenCalledTimes(1);
  });

  it("reads the list there and then while none is stored, once", async () => {
    const { as } = await signedInAs(makeTest());
    const first = await as.action(api.precons.current, {});
    expect(await as.action(api.precons.current, {})).toBe(first);
    expect(asked).toHaveBeenCalledTimes(1);
  });

  it("a newer list replaces the stored one", async () => {
    const t = makeTest();
    await t.action(internal.precons.refresh, {});
    asked.mockResolvedValueOnce(Response.json({ data: LIST.data.slice(0, 1) }));
    await t.action(internal.precons.refresh, {});
    const { as } = await signedInAs(t);
    const list = PreconList.parse(JSON.parse(await as.action(api.precons.current, {})));
    expect(list.precons).toHaveLength(1);
    expect(await t.run((ctx) => ctx.db.query("precons").collect())).toHaveLength(1);
  });

  it("says the site is not answering, and asks nothing for someone signed out", async () => {
    const t = makeTest();
    await expect(t.action(api.precons.current, {})).rejects.toThrow(/NOT_SIGNED_IN/);
    expect(asked).not.toHaveBeenCalled();
    const { as } = await signedInAs(t);
    for (const answer of [
      () => Promise.resolve(new Response("", { status: 503 })),
      () => Promise.reject(new TypeError("no network")),
      () => Promise.resolve(Response.json({ data: "none" })),
    ]) {
      asked.mockImplementationOnce(answer);
      await expect(as.action(api.precons.current, {})).rejects.toThrow(/DECK_SITE_NOT_ANSWERING/);
    }
  });

  it("the daily run reads the list", async () => {
    const t = makeTest();
    await t.action(internal.precons.daily, {});
    expect(asked).toHaveBeenCalledTimes(1);
    expect(await t.run((ctx) => ctx.db.query("precons").collect())).toHaveLength(1);
  });
});
