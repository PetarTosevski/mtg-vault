import { describe, expect, it } from "@jest/globals";
import type { Vault } from "@mtg/core";
import { fixturePrintings } from "@mtg/core/fakes";
import type { CardPrinting } from "@mtg/protocol";
import { screen, userEvent } from "@testing-library/react-native";
import { renderApp } from "../../testing/render-app.tsx";

const [, boltLea, , boltM10, , , lurrus] = fixturePrintings;
const nm = { finish: "nonfoil", condition: "NM", language: "en" } as const;
const redCommons = { kind: "colours", identity: "R", rarity: "common" } as const;

/** Two cheap Lightning Bolts and a dear one: red commons, by Cardmarket's prices. */
const bolts = async (vault: Vault) => {
  await vault.choosePriceSource("cardmarket");
  for (const printing of [boltM10, boltM10, boltLea] as CardPrinting[])
    await vault.addCopy({ printingId: printing.id, attributes: nm });
};
const moves = async (store: Awaited<ReturnType<typeof renderApp>>["store"]) =>
  (await store.readAll()).flatMap((event) => (event.type === "copy.moved" ? [event.to.kind] : []));

describe("filling a place by its scheme (tracer B1)", () => {
  it("creates a box and moves the cards it is for into it, in one press, and undoes that", async () => {
    const user = userEvent.setup();
    const { store } = await renderApp({ at: "/new/place", seed: bolts, width: 390 });
    await user.press(await screen.findByRole("button", { name: "Box" }));
    await user.type(screen.getByLabelText("Name"), "Red common bulk");
    expect(await screen.findByText("1 stays in Unfiled: 1 worth €5.00 or more.")).toBeOnTheScreen();
    await user.press(screen.getByRole("button", { name: "Create and move 2 red commons here" }));

    const notice =
      "2 red commons moved to Red common bulk. 1 stays in Unfiled: 1 worth €5.00 or more.";
    expect(await screen.findByText(notice)).toBeOnTheScreen();
    expect(await screen.findByText("Red · 2")).toBeOnTheScreen();
    expect(await moves(store)).toEqual(["box", "box"]);

    await user.press(screen.getByRole("button", { name: `Undo: ${notice}` }));
    expect(
      await screen.findByRole("button", {
        name: "Move 2 red commons here: from Unfiled to Red common bulk",
      }),
    ).toBeOnTheScreen();
    expect(await moves(store)).toEqual(["box", "box", "unfiled", "unfiled"]);
  });

  it("creates a box without moving anything when asked only that", async () => {
    const user = userEvent.setup();
    const { store } = await renderApp({ at: "/new/place", seed: bolts });
    await user.press(await screen.findByRole("button", { name: "Box" }));
    await user.type(screen.getByLabelText("Name"), "Red common bulk");
    await user.press(screen.getByRole("button", { name: "Create" }));
    await screen.findByRole("link", { name: "Open box Red common bulk" });
    expect(await moves(store)).toEqual([]);
  });

  it("fills a binder there already, whatever the cards are worth, once its scheme says for what", async () => {
    const user = userEvent.setup();
    const { store } = await renderApp({
      at: "/",
      seed: async (vault) => {
        await bolts(vault);
        await vault.createBinder("Mine");
      },
    });
    await user.press(await screen.findByRole("link", { name: "Open binder Mine" }));
    await user.press(await screen.findByRole("button", { name: "Change the scheme of Mine" }));
    expect(screen.queryByRole("button", { name: /^Move/ })).toBeNull();
    await user.press(screen.getByRole("button", { name: "Scheme: Red" }));
    await user.press(
      await screen.findByRole("button", { name: "Move 3 red cards here: from Unfiled to Mine" }),
    );
    expect(await screen.findByText("3 red cards moved to Mine.")).toBeOnTheScreen();
    expect(await moves(store)).toEqual(["binder", "binder", "binder"]);
    expect(screen.queryByRole("button", { name: /^Move/ })).toBeNull();
  });

  it("says why nothing moves when no card may", async () => {
    await renderApp({
      at: "/",
      seed: async (vault) => {
        await vault.choosePriceSource("cardmarket");
        await vault.addCopy({ printingId: lurrus!.id, attributes: nm });
        await vault.addCopy({ printingId: boltM10!.id, attributes: nm });
        await vault.createBox("Commons", ["Blue"], { kind: "rarity", rarity: "common" });
        await vault.createBox("Orzhov", [], { kind: "colours", identity: "WB" });
        await vault.createBox("Red", [], redCommons);
      },
    });
    const user = userEvent.setup();
    await user.press(await screen.findByRole("link", { name: "Open box Commons" }));
    expect(
      await screen.findByText("1 stays in Unfiled: 1 with no section for them here."),
    ).toBeOnTheScreen();
    await user.press(screen.getByRole("link", { name: "Open box Orzhov" }));
    expect(
      await screen.findByText("1 stays in Unfiled: 1 without a known price."),
    ).toBeOnTheScreen();
    expect(screen.queryByRole("button", { name: /^Move/ })).toBeNull();
  });
});

describe("one colour combination under Multicolour (decision mtg-i1y.125)", () => {
  it("is all of them until one is picked, and that is what the place is for", async () => {
    const user = userEvent.setup();
    const { store } = await renderApp({ at: "/new/place" });
    await user.type(await screen.findByLabelText("Name"), "Mine");
    expect(screen.queryByRole("button", { name: "Combination: all" })).toBeNull();
    await user.press(screen.getByRole("button", { name: "Scheme: Multicolour" }));
    expect(screen.getByRole("button", { name: "Combination: all" })).toBeSelected();
    expect(screen.queryByRole("button", { name: /^Combination: Esper/ })).toBeNull();
    await user.press(screen.getByRole("button", { name: "Combinations: four or five" }));
    expect(screen.getAllByRole("button", { name: /^Combination: (No|Five)/ })).toHaveLength(6);
    await user.press(screen.getByRole("button", { name: "Combinations: three colours" }));
    await user.press(
      screen.getByRole("button", { name: "Combination: Esper, white, blue and black" }),
    );
    expect(screen.getByText("Scheme: White, blue and black (Esper)")).toBeOnTheScreen();
    expect(screen.getByRole("button", { name: "Scheme: Multicolour" })).toBeSelected();
    await user.press(screen.getByRole("button", { name: "Rarity: Uncommons" }));
    await user.press(screen.getByRole("button", { name: "Create" }));
    await screen.findByRole("link", { name: "Open binder Mine" });
    expect(
      (await store.readAll()).flatMap((event) =>
        event.type === "binder.scheme-set" ? [event.scheme] : [],
      ),
    ).toEqual([{ kind: "colours", identity: "WUB", rarity: "uncommon" }]);
  });
});
