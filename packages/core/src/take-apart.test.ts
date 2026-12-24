import { VaultEvent } from "@mtg/protocol";
import type { CopyId, DeckId, DeckPart, Location } from "@mtg/protocol";
import { describe, expect, it } from "vitest";
import { changedSince, collectionOf, footprint } from "./checking.ts";
import { emptyCollection, replay } from "./collection.ts";
import { ALL_BACK, Vault, isVaultError } from "./index.ts";
import type { Answer, TakeApartChoice } from "./index.ts";
import {
  FixtureCatalog,
  InMemoryEventStore,
  ManualClock,
  SequentialIds,
  fixturePrintings,
} from "./testing/index.ts";

const [sol, bolt, , bolt2, krenko] = fixturePrintings;
const nm = { finish: "nonfoil", condition: "NM", language: "en" } as const;
const unfiled: Location = { kind: "unfiled" };
const code = (expected: string) => (error: unknown) =>
  isVaultError(error) && error.code === expected;
const inDeck = (deckId: DeckId, part: DeckPart = "main"): Location => ({
  kind: "deck",
  deckId,
  part,
});

/** A built Commander deck "Goblins", another "Azula", a binder and a box. */
async function setup() {
  const store = new InMemoryEventStore();
  const vault = await Vault.open({
    store,
    catalog: new FixtureCatalog(fixturePrintings),
    clock: new ManualClock(),
    ids: new SequentialIds(),
  });
  const goblins = await vault.createDeck("Goblins", "commander");
  const azula = await vault.createDeck("Azula", "modern");
  const binderId = await vault.createBinder("Rares");
  const boxId = await vault.createBox("Bulk", []);
  const box: Location = { kind: "box", boxId, sectionId: null };
  const pocket = (page: number, row = 1, column = 1): Location => ({
    kind: "binder",
    binderId,
    page,
    row,
    column,
  });
  const add = (to: Location, printing = bolt!) =>
    vault.addCopy({ printingId: printing.id, attributes: nm, to });
  /** A copy that was at `from`, then went into Goblins. */
  const pulled = async (from: Location, part: DeckPart = "main", printing = bolt!) => {
    const copy = await add(from, printing);
    await vault.moveCopy(copy, inDeck(goblins, part));
    return copy;
  };
  const plan = (choice: TakeApartChoice = ALL_BACK) =>
    vault.planTakeApart(goblins, choice).map(({ copy, to, question }) => ({
      id: copy.id,
      to,
      asks: question?.kind ?? null,
      offered: question?.offered ?? null,
    }));
  const confirmed = (choice: TakeApartChoice = ALL_BACK) =>
    vault.planTakeApart(goblins, choice).map(({ copy, to }) => ({ copyId: copy.id, to }));
  return { store, vault, goblins, azula, box, pocket, add, pulled, plan, confirmed };
}
const answers = (...given: [CopyId, Answer][]): TakeApartChoice => ({
  all: "back",
  answers: new Map(given),
});

describe("where a deck's cards go back to (tracer 8e)", () => {
  it("sends each to the pocket or box it came from, else to Unfiled", async () => {
    const { vault, goblins, box, pocket, add, pulled, plan } = await setup();
    const fromPocket = await pulled(pocket(3, 2, 1));
    const fromBox = await pulled(box);
    const loose = await pulled(unfiled);
    const traded = await pulled({ kind: "from-trade" });
    const added = await add(inDeck(goblins));
    // Made the commander since: still the same stay in the deck.
    await vault.moveCopy(fromPocket, inDeck(goblins, "commander"));
    const none = { asks: null, offered: null };
    expect(plan()).toEqual([
      { id: fromPocket, to: pocket(3, 2, 1), ...none },
      { id: fromBox, to: box, ...none },
      { id: loose, to: unfiled, ...none },
      { id: traded, to: unfiled, ...none },
      { id: added, to: unfiled, ...none },
    ]);
    expect(plan({ all: "unfiled" }).every(({ to }) => to.kind === "unfiled")).toBe(true);
  });

  it("asks when the old pocket was filled: the pocket after the binder's last card, or Unfiled", async () => {
    const { pocket, add, pulled, plan } = await setup();
    const a = await pulled(pocket(1));
    const b = await pulled(pocket(1)); // the same pocket, after `a` left it
    const c = await pulled(pocket(2, 3, 3));
    await add(pocket(1, 1, 2));
    // `a` gets the pocket back, `c` its own; `b` is asked, past page 2's last pocket.
    expect(plan()).toEqual([
      { id: a, to: pocket(1), asks: null, offered: null },
      { id: b, to: unfiled, asks: "pocket-taken", offered: pocket(3) },
      { id: c, to: pocket(2, 3, 3), asks: null, offered: null },
    ]);
    expect(plan(answers([b, "offered"]))[1]).toMatchObject({ to: pocket(3) });
  });

  it("gives accepted offers one pocket after another, without gaps for refused ones", async () => {
    const { pocket, add, pulled, plan } = await setup();
    const [a, b, c] = [await pulled(pocket(1)), await pulled(pocket(1)), await pulled(pocket(1))];
    await add(pocket(1));
    const tos = plan(answers([a, "offered"], [b, "unfiled"], [c, "offered"])).map((p) => p.to);
    expect(tos).toEqual([pocket(1, 1, 2), unfiled, pocket(1, 1, 3)]);
  });

  it("asks about a card from another deck: that deck's side, or Unfiled; a deleted deck is not offered", async () => {
    const { vault, azula, pulled, plan } = await setup();
    const copy = await pulled(inDeck(azula));
    expect(plan()).toEqual([
      { id: copy, to: unfiled, asks: "other-deck", offered: inDeck(azula, "side") },
    ]);
    expect(plan(answers([copy, "offered"]))[0]?.to).toEqual(inDeck(azula, "side"));
    await vault.deleteDeck(azula);
    expect(plan()).toEqual([{ id: copy, to: unfiled, asks: null, offered: null }]);
  });
});

describe("taking a deck apart (tracer 8e)", () => {
  it("turns a built deck into a list deck of the cards it held, all now missing", async () => {
    const { store, vault, goblins, box, pulled, confirmed } = await setup();
    await pulled(unfiled, "commander", krenko);
    const a = await pulled(box, "main", bolt);
    await pulled(unfiled, "main", bolt2);
    await pulled(unfiled, "side", sol);
    await vault.takeApart(goblins, confirmed());
    expect(vault.copiesInDeck(goblins)).toEqual([]);
    expect(vault.whereIs(a)).toEqual(box);
    expect(vault.decks()[0]).toMatchObject({
      deckKind: "list",
      lines: [
        { oracleId: krenko!.oracleId, part: "commander", count: 1 },
        { oracleId: bolt!.oracleId, part: "main", count: 2 },
        { oracleId: sol!.oracleId, part: "side", count: 1 },
      ],
    });
    const events = await store.readAll();
    for (const event of events) VaultEvent.parse(event);
    expect(replay([...events, ...events]).state.decks.get(goblins)).toEqual(vault.decks()[0]);
  });

  it("leaves a list deck's list as it was", async () => {
    const { vault, add } = await setup();
    const list = await vault.createDeck("Burn", "modern", "list");
    await vault.listCard(list, bolt!.id);
    const copyId = await add(inDeck(list));
    await vault.takeApart(list, [{ copyId, to: unfiled }]);
    expect(vault.decks().at(-1)?.lines).toEqual([
      { oracleId: bolt!.oracleId, part: "main", count: 1 },
    ]);
  });

  it("changes nothing when a confirmed pocket was filled meanwhile, or when confirmed twice", async () => {
    const { store, vault, goblins, pocket, add, pulled, confirmed } = await setup();
    const copy = await pulled(pocket(1));
    const loose = await pulled(unfiled);
    const stale = confirmed();
    const blocker = await add(pocket(1));
    const before = await store.readAll();
    await expect(vault.takeApart(goblins, stale)).rejects.toSatisfy(code("POCKET_TAKEN"));
    expect(await store.readAll()).toEqual(before);
    expect(vault.decks()[0]?.deckKind).toBe("built");
    await vault.moveCopy(blocker, unfiled);
    await vault.takeApart(goblins, stale);
    await expect(vault.takeApart(goblins, stale)).rejects.toSatisfy(code("COPY_NOT_THERE"));
    expect([vault.whereIs(copy), vault.whereIs(loose)]).toEqual([pocket(1), unfiled]);
  });
});

describe("deleting a deck (tracer 8e)", () => {
  it("moves its cards out first, then the deck is gone for good", async () => {
    const { store, vault, goblins, box, add, pulled, confirmed } = await setup();
    const copy = await pulled(box);
    await expect(vault.deleteDeck(goblins)).rejects.toSatisfy(code("DECK_NOT_EMPTY"));
    await vault.deleteDeck(goblins, confirmed());
    expect(vault.whereIs(copy)).toEqual(box);
    expect(vault.decks().map((deck) => deck.name)).toEqual(["Azula"]);
    await expect(add(inDeck(goblins))).rejects.toSatisfy(code("PLACE_UNKNOWN"));
    await expect(vault.listCard(goblins, bolt!.id)).rejects.toSatisfy(code("PLACE_UNKNOWN"));
    await expect(vault.deleteDeck(goblins)).rejects.toSatisfy(code("PLACE_UNKNOWN"));
    const { skipped } = replay(await store.readAll());
    expect(skipped).toEqual([]);
  });

  it("does not stop on a card sold from it; undoing the sale brings it back to Unfiled", async () => {
    const { vault, goblins, pulled } = await setup();
    const sold = await pulled(unfiled);
    const traded = await pulled(unfiled);
    await vault.removeCopy(sold, { kind: "sold", price: null, buyer: null });
    const trade = await vault.trade([traded], [{ printingId: sol!.id, attributes: nm }]);
    await vault.deleteDeck(goblins);
    expect(await vault.undoRemoval(sold)).toEqual(unfiled);
    await vault.undoTrade(trade);
    expect(vault.whereIs(traded)).toEqual(unfiled);
  });

  it("tells the server which decks must be empty, and stores the deck as deleted", async () => {
    const { store, vault, goblins } = await setup();
    const { state: before } = replay(await store.readAll());
    await vault.deleteDeck(goblins);
    const events = await store.readAll();
    expect([...footprint(events.slice(-1)).wholeDecks]).toEqual([goblins]);
    const { state } = replay(events.slice(-1), before);
    expect([...changedSince(before, state).decks]).toMatchObject([{ id: goblins, deleted: true }]);
    expect(collectionOf(changedSince(emptyCollection, state)).decks).toEqual(state.decks);
  });

  it("refuses to make a list of a deck that is one already", async () => {
    const { store, vault, goblins, pulled, confirmed } = await setup();
    await pulled(unfiled);
    await vault.takeApart(goblins, confirmed());
    const events = await store.readAll();
    const became = events.find((event) => event.type === "deck.became-list")!;
    const again = { ...became, id: "00000000-0000-4000-8000-00000000beef" };
    expect(replay([...events, VaultEvent.parse(again)]).skipped).toMatchObject([
      { code: "NOT_A_BUILT_DECK" },
    ]);
  });
});
