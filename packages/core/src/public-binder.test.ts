import { MAX_PUBLIC_BINDER_CARDS, PublicBinder } from "@mtg/protocol";
import type { BinderId, Location } from "@mtg/protocol";
import { describe, expect, it } from "vitest";
import {
  FixtureCatalog,
  InMemoryEventStore,
  ManualClock,
  SequentialIds,
  fixturePrintings,
} from "./fakes/index.ts";
import { Vault, publicBinder } from "./index.ts";

const [first, second] = fixturePrintings;
const nm = { finish: "nonfoil", condition: "NM", language: "en" } as const;

async function setup() {
  const store = new InMemoryEventStore();
  const vault = await Vault.open({
    store,
    catalog: new FixtureCatalog(fixturePrintings),
    clock: new ManualClock(),
    ids: new SequentialIds(),
  });
  return { store, vault };
}
const pocket = (binderId: BinderId, page: number, row: number, column: number): Location => ({
  kind: "binder",
  binderId,
  page,
  row,
  column,
});

describe("a binder as anyone sees it (decision mtg-i1y.122)", () => {
  it("is private until shared, and sharing twice records nothing more", async () => {
    const { store, vault } = await setup();
    const id = await vault.createBinder("Rares");
    expect(vault.binders()[0]?.public).toBe(false);
    await vault.shareBinder(id, true);
    await vault.shareBinder(id, true);
    expect(vault.binders()[0]?.public).toBe(true);
    await vault.shareBinder(id, false);
    expect(vault.binders()[0]?.public).toBe(false);
    expect((await store.readAll()).map((event) => event.type)).toEqual([
      "binder.created",
      "binder.shared",
      "binder.shared",
    ]);
  });

  it("tells its own cards by page with condition and language, and nothing else of them", async () => {
    const { vault } = await setup();
    const id = await vault.createBinder("Rares");
    const other = await vault.createBinder("Mine");
    const late = await vault.addCopy({
      printingId: first!.id,
      attributes: { finish: "foil", condition: "LP", language: "ja" },
      to: pocket(id, 10, 1, 1),
    });
    await vault.addCopy({ printingId: second!.id, attributes: nm, to: pocket(id, 2, 3, 1) });
    await vault.addCopy({ printingId: second!.id, attributes: nm, to: pocket(id, 2, 1, 3) });
    await vault.addCopy({ printingId: second!.id, attributes: nm, to: pocket(other, 1, 1, 1) });
    await vault.addCopy({ printingId: second!.id, attributes: nm });
    await vault.editCopy(late, { note: "from grandma" });
    await vault.markCopy(late, { forTrade: true });
    const seen = publicBinder(vault.binders()[0]!, vault.copies(), "Azula_99");
    expect(PublicBinder.parse(seen)).toEqual({
      schemaVersion: 1,
      id,
      name: "Rares",
      by: "Azula_99",
      cards: [
        { printingId: second!.id, ...nm, page: 2, row: 1, column: 3 },
        { printingId: second!.id, ...nm, page: 2, row: 3, column: 1 },
        {
          printingId: first!.id,
          finish: "foil",
          condition: "LP",
          language: "ja",
          page: 10,
          row: 1,
          column: 1,
        },
      ],
      more: false,
    });
  });

  it("is cut to what one answer may carry, and says so", async () => {
    const { vault } = await setup();
    const id = await vault.createBinder("Huge");
    const copyId = await vault.addCopy({
      printingId: first!.id,
      attributes: nm,
      to: pocket(id, 1, 1, 1),
    });
    const copy = vault.copy(copyId)!;
    const copies = Array.from({ length: MAX_PUBLIC_BINDER_CARDS + 1 }, (_, n) => ({
      ...copy,
      location: pocket(id, n + 1, 1, 1),
    }));
    const seen = publicBinder(vault.binders()[0]!, copies.reverse());
    expect(seen.more).toBe(true);
    expect(seen.cards).toHaveLength(MAX_PUBLIC_BINDER_CARDS);
    expect(seen.cards[0]?.page).toBe(1);
  });
});
