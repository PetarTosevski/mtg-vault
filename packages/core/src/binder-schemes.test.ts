import { describe, expect, it } from "vitest";
import { sameScheme, schemeFromName, schemeName } from "./binder-schemes.ts";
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
    expect(schemeFromName("my GREEN rares")).toEqual(colours("G"));
    expect(schemeFromName("Izzet")).toEqual(colours("UR"));
    expect(schemeFromName("Colorless & artifacts")).toEqual(colours(""));
    expect(schemeFromName("Gold cards")).toEqual(multicolour);
    expect(schemeFromName("Multicolour")).toEqual(multicolour);
  });

  it("proposes nothing when the name names no scheme, or more than one", () => {
    expect(schemeFromName("Rares")).toBeNull();
    expect(schemeFromName("")).toBeNull();
    expect(schemeFromName("Black and white")).toBeNull();
    // A word inside another is no colour.
    expect(schemeFromName("Redundant copies")).toBeNull();
    expect(schemeFromName("Blue, the blue one")).toEqual(colours("U"));
  });
});

describe("schemeName", () => {
  it("says a scheme in words", () => {
    expect(schemeName(colours("U"))).toBe("Blue");
    expect(schemeName(colours("UR"))).toBe("Blue and red (Izzet)");
    expect(schemeName(colours("WUB"))).toBe("White, blue and black");
    expect(schemeName(colours(""))).toBe("Colourless");
    expect(schemeName(multicolour)).toBe("Multicolour");
  });
});

describe("sameScheme", () => {
  it("compares what two schemes are for", () => {
    expect(sameScheme(null, null)).toBe(true);
    expect(sameScheme(colours("U"), colours("U"))).toBe(true);
    expect(sameScheme(colours("U"), colours("UR"))).toBe(false);
    expect(sameScheme(colours(""), null)).toBe(false);
    expect(sameScheme(multicolour, multicolour)).toBe(true);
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
