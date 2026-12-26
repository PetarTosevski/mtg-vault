import { NO_MARKS, VaultEvent } from "@mtg/protocol";
import type { OracleId } from "@mtg/protocol";
import { describe, expect, it } from "vitest";
import { Vault, fillList, isVaultError, looseCopies, pullList } from "./index.ts";
import {
  FixtureCatalog,
  InMemoryEventStore,
  ManualClock,
  SequentialIds,
  fixturePrintings,
} from "./testing/index.ts";

const sol = fixturePrintings[0]!;
const attributes = { finish: "nonfoil", condition: "NM", language: "en" } as const;
const card = { printingId: sol.id, attributes };
const asking = { price: { amount: 250, currency: "EUR" }, where: "Cardmarket" };

async function setup() {
  const store = new InMemoryEventStore();
  const vault = await Vault.open({
    store,
    catalog: new FixtureCatalog(fixturePrintings),
    clock: new ManualClock(),
    ids: new SequentialIds(),
  });
  const binderId = await vault.createBinder("Rares");
  const copy = await vault.addCopy({ ...card, to: { kind: "binder", binderId } });
  return { store, vault, binderId, copy };
}

describe("lent, for sale, for trade (tracer C2)", () => {
  it("keeps a lent card's pocket, and Returned takes only that mark off", async () => {
    const { store, vault, copy } = await setup();
    const pocket = vault.whereIs(copy);
    expect(vault.copy(copy)?.marks).toEqual(NO_MARKS);
    await vault.markCopy(copy, { lent: { to: "Marko" } });
    await vault.markCopy(copy, { forSale: asking });
    expect(vault.whereIs(copy)).toEqual(pocket);
    expect(vault.copy(copy)?.marks).toEqual({
      lent: { to: "Marko" },
      forSale: asking,
      forTrade: false,
    });
    await vault.markCopy(copy, { lent: null });
    const before = (await store.readAll()).length;
    await vault.markCopy(copy, { lent: null, forSale: { ...asking } });
    const events = await store.readAll();
    expect(events).toHaveLength(before);
    expect(VaultEvent.parse(events.at(-1))).toMatchObject({ changes: { lent: null } });
    expect(vault.copy(copy)?.marks).toEqual({ ...NO_MARKS, forSale: asking });
  });

  it("follows the card when it moves, and comes back when its sale is undone", async () => {
    const { vault, copy } = await setup();
    await vault.markCopy(copy, { forSale: asking, forTrade: true });
    await vault.moveCopy(copy, { kind: "unfiled" });
    await vault.removeCopy(copy, { kind: "sold", price: asking.price, buyer: null });
    expect(vault.tradePile()).toEqual([]);
    await expect(vault.markCopy(copy, { forTrade: false })).rejects.toSatisfy(
      (error: unknown) => isVaultError(error) && error.code === "COPY_GONE",
    );
    await vault.undoRemoval(copy);
    expect(vault.copy(copy)?.marks).toEqual({ lent: null, forSale: asking, forTrade: true });
  });

  it("piles up marked cards and every card in a trade binder", async () => {
    const { store, vault, binderId, copy } = await setup();
    const marked = await vault.addCopy(card);
    await vault.addCopy(card);
    await vault.markCopy(marked, { forTrade: true });
    expect(vault.tradePile().map(({ id }) => id)).toEqual([marked]);
    await vault.markBinder(binderId, true);
    await vault.markBinder(binderId, true);
    expect(vault.tradePile().map(({ id }) => id)).toEqual([copy, marked]);
    expect((await store.readAll()).filter((e) => e.type === "binder.marked")).toHaveLength(1);
    // The binder says so, not the card: out of it, the card is not for trade.
    await vault.moveCopy(copy, { kind: "unfiled" });
    expect(vault.tradePile().map(({ id }) => id)).toEqual([marked]);
  });

  it("never picks a lent card for a deck by itself, but offers it", async () => {
    const { vault, copy } = await setup();
    const deckId = await vault.createDeck("Rocks", "vintage", "list");
    await vault.listCard(deckId, sol.id);
    await vault.markCopy(copy, { lent: { to: null } });
    expect(looseCopies(vault.copies())).toEqual([]);
    const deck = vault.decks()[0]!;
    const oracleOf = (): OracleId => sol.oracleId;
    const [pull] = pullList(deck, fillList(deck, [], oracleOf), vault.copies(), oracleOf);
    expect(pull?.picks).toEqual([]);
    expect(pull?.options.map(({ id }) => id)).toEqual([copy]);
  });
});
