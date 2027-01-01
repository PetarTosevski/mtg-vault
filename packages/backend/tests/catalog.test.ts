import { CATALOG_SCHEMA_VERSION, CatalogFile, POOL_FORMATS, TwoCardCombo } from "@mtg/protocol";
import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";
import { api, internal } from "../convex/_generated/api";
import {
  MAX_INVALID_LINES,
  readCombos,
  readTagged,
  refreshCatalog,
} from "../convex/lib/catalogRefresh";
import type { Published, RefreshDeps } from "../convex/lib/catalogRefresh";
import { makeTest, signedInAs } from "./setup";

const uuid = (n: number) => `00000000-0000-4000-8000-${n.toString(16).padStart(12, "0")}`;
const scryfallCard = (n: number) =>
  JSON.stringify({
    id: uuid(n),
    oracle_id: uuid(1),
    name: "Sol Ring",
    set: `s${n}`,
    set_type: "core",
    collector_number: String(n),
    rarity: "uncommon",
    released_at: "2020-01-01",
    digital: false,
    promo: false,
    games: ["paper"],
    layout: "normal",
    type_line: "Artifact",
    cmc: 1,
    color_identity: [],
    legalities: Object.fromEntries(
      ["commander", ...POOL_FORMATS].map((format) => [format, "legal"]),
    ),
    prices: { eur: "1.20", usd: "1.99", usd_foil: null },
  });

const index = (updatedAt: string) => ({
  data: [
    {
      type: "default_cards",
      updated_at: updatedAt,
      jsonl_download_uri: "https://data.scryfall.io/x.jsonl.gz",
    },
  ],
});

const combo = { id: "1-2", cards: [uuid(1), uuid(2)], results: ["Infinite mana"] };

/** A refresh against a fake Scryfall and store, recording what it published. */
function fakes(lines: string[], published: Published | null) {
  const calls = { published: [] as CatalogFile[], checked: [] as string[], priced: [] as string[] };
  const deps: RefreshDeps = {
    fetchIndex: () => Promise.resolve(index("2026-12-09T10:00:00.000+00:00")),
    async *lines() {
      for (const line of lines) yield await Promise.resolve(line);
    },
    tagged: () => Promise.resolve({ ramp: new Set([uuid(1)]) }),
    combos: () => Promise.resolve([TwoCardCombo.parse(combo)]),
    hash: (text) => Promise.resolve(`v${text.length}`),
    latest: () => Promise.resolve(published),
    publish: (file) => {
      calls.published.push(file);
      return Promise.resolve();
    },
    markChecked: (at) => {
      calls.checked.push(at);
      return Promise.resolve();
    },
    recordPrices: (catalog) => {
      calls.priced.push(catalog.pricesAt);
      return Promise.resolve();
    },
  };
  return { deps, calls };
}

describe("readTagged", () => {
  const page = (ids: number[], next?: string) => ({
    data: ids.map((n) => ({ oracle_id: uuid(n) })),
    has_more: next !== undefined,
    ...(next === undefined ? {} : { next_page: next }),
  });

  it("reads every page of each tag's search, and leaves out a list it can't read", async () => {
    const asked: string[] = [];
    const warned: string[] = [];
    const tagged = await readTagged(
      (url) => {
        asked.push(url);
        if (url.includes("otag%3Aramp")) return Promise.resolve(page([1, 2], "https://next/ramp"));
        if (url === "https://next/ramp") return Promise.resolve(page([3]));
        if (url.includes("otag%3Atutor")) return Promise.reject(new Error("404"));
        // A two-faced card says which card it is on its front face.
        if (url.includes("otag%3Adraw"))
          return Promise.resolve({
            data: [{ card_faces: [{ oracle_id: uuid(9) }] }],
            has_more: false,
          });
        if (url.includes("gamechanger%3Afastmana")) return Promise.resolve(page([7]));
        return Promise.resolve(page([]));
      },
      (message) => warned.push(message),
    );
    expect(tagged.ramp).toEqual(new Set([uuid(1), uuid(2), uuid(3)]));
    expect(tagged.draw).toEqual(new Set([uuid(9)]));
    expect(tagged.removal).toEqual(new Set());
    // Fast mana is Scryfall's own list of permanent fast mana Game Changers.
    expect(tagged["fast-mana"]).toEqual(new Set([uuid(7)]));
    expect(tagged.tutor).toBeUndefined();
    expect(warned).toHaveLength(1);
    expect(asked[0]).toBe("https://api.scryfall.com/cards/search?unique=cards&q=otag%3Aramp");
  });
});

describe("refreshCatalog", () => {
  it("builds and publishes a card list from Scryfall's file", async () => {
    const { deps, calls } = fakes([scryfallCard(10), scryfallCard(11)], null);
    expect(await refreshCatalog(deps)).toBe("published");
    expect(calls.published).toHaveLength(1);
    const file = CatalogFile.parse(calls.published[0]);
    expect(file.cards[0]?.[3]).toHaveLength(2);
    // What Scryfall's tags say the card does comes with it (tracer G4).
    expect(file.schemaVersion === CATALOG_SCHEMA_VERSION && file.cards[0]?.[4].tags).toEqual([
      "ramp",
    ]);
    expect(file.version).toMatch(/^v\d+$/);
  });

  it("ships Commander Spellbook's two-card combos with the cards (tracer C1)", async () => {
    const { deps, calls } = fakes([scryfallCard(10)], null);
    await refreshCatalog(deps);
    const file = CatalogFile.parse(calls.published[0]);
    expect(file.schemaVersion === CATALOG_SCHEMA_VERSION && file.combos).toEqual([combo]);
  });

  it("still publishes cards and prices when the combos could not be read, without combos", async () => {
    const { deps, calls } = fakes([scryfallCard(10)], null);
    const warned: string[] = [];
    deps.combos = () =>
      readCombos(
        () => Promise.reject(new Error("503")),
        (message) => warned.push(message),
      );
    expect(await refreshCatalog(deps)).toBe("published");
    const file = CatalogFile.parse(calls.published[0]);
    expect(file.cards).toHaveLength(1);
    expect(file).not.toHaveProperty("combos");
    expect(warned).toHaveLength(1);
  });

  it("publishes a new list when only the combos changed", async () => {
    const first = fakes([scryfallCard(10)], null);
    await refreshCatalog(first.deps);
    const { deps, calls } = fakes([scryfallCard(10)], {
      version: first.calls.published[0]!.version,
      schemaVersion: CATALOG_SCHEMA_VERSION,
      scryfallUpdatedAt: "older",
    });
    deps.combos = () =>
      Promise.resolve([TwoCardCombo.parse(combo), TwoCardCombo.parse({ ...combo, id: "1-3" })]);
    expect(await refreshCatalog(deps)).toBe("published");
    expect(calls.published).toHaveLength(1);
  });

  it("keeps Scryfall's prices, dated when Scryfall updated its file", async () => {
    const { deps, calls } = fakes([scryfallCard(10)], null);
    await refreshCatalog(deps);
    const file = CatalogFile.parse(calls.published[0]);
    if (file.schemaVersion !== CATALOG_SCHEMA_VERSION)
      throw new Error("expected a list with prices");
    expect(file.pricesAt).toBe("2026-12-09T10:00:00.000+00:00");
    expect(file.cards[0]?.[3][0]?.[5]).toEqual([120, null, null, 199, null, null]);
  });

  it.each([1, 2])(
    "rebuilds a version %i list even when Scryfall's file is the same (rule 7)",
    async (schemaVersion) => {
      const { deps, calls } = fakes([scryfallCard(10)], {
        version: "v1",
        schemaVersion,
        scryfallUpdatedAt: "2026-12-09T10:00:00.000+00:00",
      });
      expect(await refreshCatalog(deps)).toBe("published");
      expect(calls.published[0]?.schemaVersion).toBe(CATALOG_SCHEMA_VERSION);
    },
  );

  it("does nothing when Scryfall's file has not changed since the last check", async () => {
    const { deps, calls } = fakes([scryfallCard(10)], {
      version: "v1",
      schemaVersion: CATALOG_SCHEMA_VERSION,
      scryfallUpdatedAt: "2026-12-09T10:00:00.000+00:00",
    });
    const lines = vi.spyOn(deps, "lines");
    expect(await refreshCatalog(deps)).toBe("scryfall-unchanged");
    expect(lines).not.toHaveBeenCalled();
    expect(calls.published).toEqual([]);
    expect(calls.priced).toEqual([]);
  });

  it("publishes nothing new when the cards are the same, only notes the check", async () => {
    const first = fakes([scryfallCard(10)], null);
    await refreshCatalog(first.deps);
    const version = first.calls.published[0]!.version;
    const { deps, calls } = fakes([scryfallCard(10)], {
      version,
      schemaVersion: CATALOG_SCHEMA_VERSION,
      scryfallUpdatedAt: "older",
    });
    expect(await refreshCatalog(deps)).toBe("cards-unchanged");
    expect(calls.published).toEqual([]);
    // A card someone added since yesterday still gets its first day of prices (tracer PH1).
    expect(first.calls.priced).toEqual(["2026-12-09T10:00:00.000+00:00"]);
    expect(calls.priced).toEqual(["2026-12-09T10:00:00.000+00:00"]);
    expect(calls.checked).toEqual(["2026-12-09T10:00:00.000+00:00"]);
  });

  it("refuses to publish when too many lines do not parse (Scryfall changed its format)", async () => {
    const broken = Array.from({ length: MAX_INVALID_LINES + 1 }, () => "{}");
    const { deps, calls } = fakes([scryfallCard(10), ...broken], null);
    await expect(refreshCatalog(deps)).rejects.toThrow(/did not parse/);
    expect(calls.published).toEqual([]);
    expect(calls.priced).toEqual([]);
  });

  it("fails when Scryfall no longer lists the file", async () => {
    const { deps } = fakes([], null);
    deps.fetchIndex = () => Promise.resolve({ data: [] });
    await expect(refreshCatalog(deps)).rejects.toThrow(/default_cards/);
  });
});

describe("catalog functions", () => {
  // Convex provides the backend's HTTP address at runtime; convex-test does not.
  const saved = process.env.CONVEX_SITE_URL;
  beforeAll(() => {
    process.env.CONVEX_SITE_URL = "https://backend.example.test";
  });
  afterAll(() => {
    if (saved === undefined) delete process.env.CONVEX_SITE_URL;
    else process.env.CONVEX_SITE_URL = saved;
  });

  async function store(t: ReturnType<typeof makeTest>, version: string) {
    const storageId = await t.run((ctx) => ctx.storage.store(new Blob([`gz:${version}`])));
    await t.mutation(internal.catalog.record, {
      version,
      schemaVersion: 1,
      storageId,
      scryfallUpdatedAt: `at-${version}`,
      cards: 1,
      printings: 2,
      bytes: 10,
    });
    return storageId;
  }

  it("tells a signed-in device the current version and where to download it", async () => {
    const t = makeTest();
    const { as } = await signedInAs(t);
    expect(await as.query(api.catalog.current, {})).toBeNull();
    await store(t, "aaa");
    await store(t, "bbb");
    const current = await as.query(api.catalog.current, {});
    expect(current).toMatchObject({ version: "bbb", bytes: 10 });
    expect(current?.url).toBe("https://backend.example.test/catalog?v=bbb");
  });

  it("keeps the two newest card lists and deletes older files (D8)", async () => {
    const t = makeTest();
    const first = await store(t, "aaa");
    await store(t, "bbb");
    await store(t, "ccc");
    const versions = await t.run(async (ctx) =>
      (await ctx.db.query("catalogs").collect()).map((row) => row.version),
    );
    expect(versions).toEqual(["bbb", "ccc"]);
    expect(await t.run((ctx) => ctx.storage.get(first))).toBeNull();
  });

  it("notes a check against Scryfall on the newest list", async () => {
    const t = makeTest();
    await store(t, "aaa");
    await t.mutation(internal.catalog.markChecked, { scryfallUpdatedAt: "later" });
    expect(await t.query(internal.catalog.latest, {})).toEqual({
      version: "aaa",
      schemaVersion: 1,
      scryfallUpdatedAt: "later",
    });
  });

  it("serves a stored version gzipped, cacheable and to any site; 404 for an unknown one", async () => {
    const t = makeTest();
    await store(t, "aaa");
    const res = await t.fetch("/catalog?v=aaa");
    expect(res.status).toBe(200);
    expect(res.headers.get("Content-Encoding")).toBe("gzip");
    expect(res.headers.get("Access-Control-Allow-Origin")).toBe("*");
    expect(res.headers.get("Cache-Control")).toContain("immutable");
    expect((await t.fetch("/catalog?v=zzz")).status).toBe(404);
    expect((await t.fetch("/catalog")).status).toBe(404);
  });
});
