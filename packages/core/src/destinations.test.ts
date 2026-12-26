import { VaultEvent } from "@mtg/protocol";
import type { BinderId, Location } from "@mtg/protocol";
import { describe, expect, it } from "vitest";
import { footprint } from "./checking.ts";
import { Vault, isVaultError } from "./index.ts";
import {
  FixtureCatalog,
  InMemoryEventStore,
  ManualClock,
  SequentialIds,
  fixturePrintings,
} from "./testing/index.ts";

const attributes = { finish: "nonfoil", condition: "NM", language: "en" } as const;
const card = { printingId: fixturePrintings[0]!.id, attributes };
const pocket = (binderId: BinderId, page: number, row: number, column: number) =>
  ({ kind: "binder", binderId, page, row, column }) as const;
const code = (expected: string) => (error: unknown) =>
  isVaultError(error) && error.code === expected;

async function setup() {
  const store = new InMemoryEventStore();
  const deps = {
    store,
    catalog: new FixtureCatalog(fixturePrintings),
    clock: new ManualClock(),
    ids: new SequentialIds(),
  };
  const vault = await Vault.open(deps);
  const binderId = await vault.createBinder("Rares");
  return { store, deps, vault, binderId, rares: { kind: "binder", binderId } as const };
}

describe("where new cards go (tracer F1)", () => {
  it("is Unfiled, and From Trade for trades, until chosen; each intake remembers its own", async () => {
    const { store, deps, vault, rares } = await setup();
    expect(vault.destinationFor("search")).toEqual({ kind: "unfiled" });
    expect(vault.destinationFor("import")).toEqual({ kind: "unfiled" });
    expect(vault.destinationFor("trade")).toEqual({ kind: "from-trade" });
    await vault.chooseDestination("search", rares);
    await vault.chooseDestination("search", { ...rares });

    const again = await Vault.open(deps);
    expect(again.destinationFor("search")).toEqual(rares);
    expect(again.destinationFor("import")).toEqual({ kind: "unfiled" });
    const chosen = (await store.readAll()).filter((e) => e.type === "intake.destination-chosen");
    expect(chosen).toHaveLength(1);
    expect(VaultEvent.parse(chosen[0])).toEqual(chosen[0]);
  });

  it("refuses a place that does not exist", async () => {
    const { vault } = await setup();
    const binderId = "00000000-0000-4000-8000-00000000dead" as BinderId;
    await expect(vault.chooseDestination("import", { kind: "binder", binderId })).rejects.toSatisfy(
      code("PLACE_UNKNOWN"),
    );
    expect(vault.destinationFor("import")).toEqual({ kind: "unfiled" });
  });

  it("takes the pocket after the last filled one, leaving gaps, and turns the page", async () => {
    const { vault, binderId, rares } = await setup();
    expect(vault.nextPocket(binderId)).toEqual(pocket(binderId, 1, 1, 1));
    await vault.addCopy({ ...card, to: pocket(binderId, 1, 1, 2) });
    await vault.addCopy({ ...card, to: pocket(binderId, 2, 3, 2) });
    // Two presses at once take two pockets.
    const added = await Promise.all([
      vault.addCopy({ ...card, to: rares }),
      vault.addCopy({ ...card, to: rares }),
    ]);
    expect(added.map((id) => vault.whereIs(id))).toEqual([
      pocket(binderId, 2, 3, 3),
      pocket(binderId, 3, 1, 1),
    ]);
  });

  it("does not count a card that left: its pocket is after the last filled one again", async () => {
    const { vault, binderId, rares } = await setup();
    const copy = await vault.addCopy({ ...card, to: rares });
    await vault.removeCopy(copy, { kind: "mistake" });
    expect(vault.nextPocket(binderId)).toEqual(pocket(binderId, 1, 1, 1));
  });

  it("imports into pockets one after another", async () => {
    const { vault, binderId, rares } = await setup();
    await vault.importCopies(Array(10).fill(card), rares);
    const places: Location[] = vault.copies().map((copy) => copy.location);
    expect(places[0]).toEqual(pocket(binderId, 1, 1, 1));
    expect(places[8]).toEqual(pocket(binderId, 1, 3, 3));
    expect(places[9]).toEqual(pocket(binderId, 2, 1, 1));
  });

  it("puts the cards of a trade there, the given card's pocket staying empty, and undoes it", async () => {
    const { store, vault, binderId, rares } = await setup();
    const given = await vault.addCopy({ ...card, to: rares });
    const trade = await vault.trade([given], [card, card], rares);
    expect(vault.copies().map((copy) => copy.location)).toEqual([
      pocket(binderId, 1, 1, 2),
      pocket(binderId, 1, 1, 3),
    ]);
    const event = VaultEvent.parse((await store.readAll()).at(-1));
    expect(footprint([event]).pockets.size).toBe(3);
    await vault.undoTrade(trade);
    expect(vault.copies().map((copy) => copy.id)).toEqual([given]);
    expect(vault.nextPocket(binderId)).toEqual(pocket(binderId, 1, 1, 2));
  });

  it("writes a trade into From Trade as before destinations existed", async () => {
    const { store, vault } = await setup();
    const given = await vault.addCopy(card);
    await vault.trade([given], [card]);
    const event = (await store.readAll()).at(-1);
    expect(event?.type === "trade.made" && event.received[0]).not.toHaveProperty("to");
    expect(vault.copiesAt({ kind: "from-trade" })).toHaveLength(1);
  });
});
