import { VaultEvent } from "@mtg/protocol";
import type { DeckFormat, DeckKind, PrintingId } from "@mtg/protocol";
import { describe, expect, it } from "vitest";
import { Vault, fillList, isVaultError, notOwned, proxiesPlayed, pullList } from "./index.ts";
import {
  FixtureCatalog,
  InMemoryEventStore,
  ManualClock,
  SequentialIds,
  fixturePrintings,
} from "./testing/index.ts";

const [sol, bolt] = fixturePrintings;
const attributes = { finish: "nonfoil", condition: "NM", language: "en" } as const;
const unfiled = { kind: "unfiled" } as const;
const code = (expected: string) => (error: unknown) =>
  isVaultError(error) && error.code === expected;
const oracleOf = (id: PrintingId) => fixturePrintings.find((p) => p.id === id)?.oracleId;

async function setup(kind: DeckKind, format: DeckFormat = "vintage") {
  const store = new InMemoryEventStore();
  const deps = {
    store,
    catalog: new FixtureCatalog(fixturePrintings),
    clock: new ManualClock(),
    ids: new SequentialIds(),
  };
  const vault = await Vault.open(deps);
  const deckId = await vault.createDeck("Burn", format, kind);
  const deck = () => vault.decks()[0]!;
  const filled = () => fillList(deck(), vault.copies(), oracleOf);
  return { store, deps, vault, deckId, deck, filled };
}
const main = (oracleId = bolt!.oracleId, count = 1) => ({ oracleId, part: "main", count });

describe("proxies (tracer C3)", () => {
  it("are cards of a built deck, not owned, and come out one by one", async () => {
    const { store, deps, vault, deckId, deck, filled } = await setup("built");
    await vault.addProxy(deckId, bolt!.oracleId);
    await vault.addProxy(deckId, bolt!.oracleId);
    await vault.addProxy(deckId, sol!.oracleId, "side");
    expect(vault.copies()).toEqual([]);
    expect(filled().lines).toMatchObject([
      { ...main(), count: 2, proxied: 2, missing: 0 },
      { oracleId: sol!.oracleId, part: "side", proxied: 1 },
    ]);
    expect(proxiesPlayed(filled())).toBe(2);
    await vault.removeProxy(deckId, bolt!.oracleId, "main");
    expect((await Vault.open(deps)).decks()[0]?.proxies).toEqual(deck().proxies);
    await vault.removeProxy(deckId, bolt!.oracleId, "main");
    await expect(vault.removeProxy(deckId, bolt!.oracleId, "main")).rejects.toSatisfy(
      code("NO_SUCH_PROXY"),
    );
    for (const event of await store.readAll()) expect(VaultEvent.parse(event)).toEqual(event);
  });

  it("refuses a slot the format lacks", async () => {
    const { vault, deckId } = await setup("built");
    await expect(vault.addProxy(deckId, bolt!.oracleId, "commander")).rejects.toSatisfy(
      code("PLACE_UNKNOWN"),
    );
  });

  it("stand in for a listed card, which is then not fetched or wished for, until a real one comes", async () => {
    const { vault, deckId, deck, filled } = await setup("list");
    await vault.listCard(deckId, bolt!.id);
    await vault.listCard(deckId, bolt!.id);
    await vault.addProxy(deckId, bolt!.oracleId);
    expect(filled().lines).toMatchObject([{ copies: [], proxied: 1, missing: 1 }]);
    const pulls = pullList(deck(), filled(), vault.copies(), oracleOf);
    expect(notOwned(pulls)).toEqual([{ oracleId: bolt!.oracleId, count: 1 }]);

    const to = { kind: "deck", deckId, part: "main" } as const;
    await vault.addCopy({ printingId: bolt!.id, attributes, to });
    expect(filled().lines).toMatchObject([{ proxied: 1, missing: 0 }]);
    await vault.addCopy({ printingId: bolt!.id, attributes, to });
    expect(filled().lines).toMatchObject([{ proxied: 0, missing: 0 }]);
  });

  it("leaves with the card it stood in for when that goes off the list", async () => {
    const { vault, deckId, deck } = await setup("list");
    await vault.listCard(deckId, bolt!.id);
    await vault.listCard(deckId, bolt!.id);
    await vault.addProxy(deckId, bolt!.oracleId);
    await vault.unlistCard(deckId, bolt!.oracleId, "main");
    expect(deck().proxies).toEqual([main()]);
    await vault.unlistCard(deckId, bolt!.oracleId, "main");
    expect(deck()).toMatchObject({ lines: [], proxies: [] });
  });

  it("are taken out with the deck: a built one lists their cards, a list deck misses them again", async () => {
    const built = await setup("built");
    const to = { kind: "deck", deckId: built.deckId, part: "main" } as const;
    const copyId = await built.vault.addCopy({ printingId: bolt!.id, attributes, to });
    await built.vault.addProxy(built.deckId, bolt!.oracleId);
    await built.vault.addProxy(built.deckId, sol!.oracleId);
    await built.vault.takeApart(built.deckId, [{ copyId, to: unfiled }]);
    expect(built.deck()).toMatchObject({
      deckKind: "list",
      lines: [main(bolt!.oracleId, 2), main(sol!.oracleId)],
      proxies: [],
    });

    const list = await setup("list");
    await list.vault.listCard(list.deckId, bolt!.id);
    await list.vault.addProxy(list.deckId, bolt!.oracleId);
    await list.vault.takeApart(list.deckId, []);
    expect(list.filled().lines).toMatchObject([{ proxied: 0, missing: 1 }]);
  });

  it("move among the deck's cards in a format without their slot", async () => {
    const { vault, deckId, deck } = await setup("built", "commander");
    await vault.addProxy(deckId, bolt!.oracleId, "commander");
    await vault.addProxy(deckId, bolt!.oracleId);
    await vault.changeFormat(deckId, "modern");
    expect(deck().proxies).toEqual([main(bolt!.oracleId, 2)]);
  });
});
