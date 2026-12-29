import { describe, expect, it } from "@jest/globals";
import type { Vault } from "@mtg/core";
import { fixturePrintings } from "@mtg/core/fakes";
import { screen, userEvent, waitFor } from "@testing-library/react-native";
import { renderApp } from "../../testing/render-app.tsx";

const schemeEvents = async (store: Awaited<ReturnType<typeof renderApp>>["store"]) =>
  (await store.readAll()).flatMap((event) =>
    event.type === "binder.scheme-set" || event.type === "box.scheme-set" ? [event.scheme] : [],
  );

describe("a binder's scheme (tracer F1)", () => {
  it("proposes a scheme from the name, and creates the binder with it", async () => {
    const user = userEvent.setup();
    const { store } = await renderApp({ at: "/new/place" });
    expect(await screen.findByText("No scheme")).toBeOnTheScreen();

    await user.type(screen.getByLabelText("Name"), "Blue rares");
    expect(screen.getByText("Scheme: Blue · rares and mythics")).toBeOnTheScreen();
    expect(screen.getByRole("button", { name: "Scheme: Blue" })).toBeSelected();
    expect(screen.getByRole("button", { name: "Rarity: Rares and mythics" })).toBeSelected();
    expect(screen.getByText(/Proposed from its name/)).toBeOnTheScreen();
    await user.press(screen.getByRole("button", { name: "Create" }));

    await user.press(await screen.findByRole("link", { name: "Open binder Blue rares" }));
    expect(await screen.findByText("Scheme: Blue · rares and mythics")).toBeOnTheScreen();
    expect(await schemeEvents(store)).toEqual([{ kind: "colours", identity: "U", rarity: "rare" }]);
  });

  it("keeps what the user chose over what the name says", async () => {
    const user = userEvent.setup();
    const { store } = await renderApp({ at: "/new/place" });
    await user.type(await screen.findByLabelText("Name"), "Izzet");
    expect(screen.getByText("Scheme: Blue and red (Izzet)")).toBeOnTheScreen();

    await user.press(screen.getByRole("button", { name: "Scheme: none" }));
    await user.type(screen.getByLabelText("Name"), " and green");
    expect(screen.getByText("No scheme")).toBeOnTheScreen();
    expect(screen.queryByText(/Proposed from its name/)).toBeNull();
    await user.press(screen.getByRole("button", { name: "Create" }));

    await screen.findByRole("link", { name: "Open binder Izzet and green" });
    expect(await schemeEvents(store)).toEqual([]);
  });

  it("shows a binder's scheme on its screen and changes it there", async () => {
    const user = userEvent.setup();
    const { store } = await renderApp({
      at: "/",
      seed: async (vault) => {
        await vault.createBinder("Rares");
      },
    });
    await user.press(await screen.findByRole("link", { name: "Open binder Rares" }));
    expect(await screen.findByText("No scheme")).toBeOnTheScreen();

    await user.press(screen.getByRole("button", { name: "Change the scheme of Rares" }));
    await user.press(screen.getByRole("button", { name: "Scheme: Blue" }));
    await user.press(screen.getByRole("button", { name: "Scheme: Red" }));
    expect(await screen.findByText("Scheme: Blue and red (Izzet)")).toBeOnTheScreen();
    await user.press(screen.getByRole("button", { name: "Scheme: Red" }));
    await user.press(screen.getByRole("button", { name: "Scheme: Blue" }));
    expect(await screen.findByText("No scheme")).toBeOnTheScreen();
    await user.press(screen.getByRole("button", { name: "Scheme: Colourless" }));
    await user.press(screen.getByRole("button", { name: "Scheme: Multicolour" }));
    await user.press(screen.getByRole("button", { name: "Done with the scheme of Rares" }));

    expect(screen.getByText("Scheme: Multicolour")).toBeOnTheScreen();
    expect(screen.queryByRole("button", { name: "Scheme: Blue" })).toBeNull();
    expect(await schemeEvents(store)).toEqual([
      { kind: "colours", identity: "U" },
      { kind: "colours", identity: "UR" },
      { kind: "colours", identity: "U" },
      null,
      { kind: "colours", identity: "" },
      { kind: "multicolour" },
    ]);
  });

  it("gives a box a scheme by rarity or for lands, from its name or by hand (tracer F2)", async () => {
    const user = userEvent.setup();
    const { store } = await renderApp({ at: "/new/place" });
    await user.press(await screen.findByRole("button", { name: "Box" }));
    await user.type(screen.getByLabelText("Name"), "Blue commons");
    expect(screen.getByText("Scheme: Blue · commons")).toBeOnTheScreen();
    await user.press(screen.getByRole("button", { name: "Create" }));

    await user.press(await screen.findByRole("link", { name: "Open box Blue commons" }));
    expect(await screen.findByText("Scheme: Blue · commons")).toBeOnTheScreen();
    await user.press(screen.getByRole("button", { name: "Change the scheme of Blue commons" }));
    await user.press(screen.getByRole("button", { name: "Scheme: Blue" }));
    expect(await screen.findByText("Scheme: Commons")).toBeOnTheScreen();
    await user.press(screen.getByRole("button", { name: "Rarity: Uncommons" }));
    await user.press(screen.getByRole("button", { name: "Scheme: Basic lands" }));
    expect(await screen.findByText("Scheme: Basic lands")).toBeOnTheScreen();
    await user.press(screen.getByRole("button", { name: "Rarity: any" }));
    expect(await screen.findByText("No scheme")).toBeOnTheScreen();

    expect(await schemeEvents(store)).toEqual([
      { kind: "colours", identity: "U", rarity: "common" },
      { kind: "rarity", rarity: "common" },
      { kind: "rarity", rarity: "uncommon" },
      { kind: "lands", lands: "basic" },
      null,
    ]);
  });
});

describe("suggestions for an unfiled card (tracer F2)", () => {
  const attributes = { finish: "nonfoil", condition: "NM", language: "en" } as const;
  const movedTo = async (store: Awaited<ReturnType<typeof renderApp>>["store"]) =>
    (await store.readAll())
      .flatMap((event) => (event.type === "copy.moved" ? [event.to] : []))
      .at(-1);
  const seedPlaces = async (vault: Vault) => {
    await vault.createBinder("Red", { kind: "colours", identity: "R" });
    await vault.createBinder("Blue", { kind: "colours", identity: "U" });
    await vault.createBox("Red commons", [], { kind: "colours", identity: "R", rarity: "common" });
    await vault.createBox("Uncommons", ["Blue", "Red"], { kind: "rarity", rarity: "uncommon" });
    await vault.createBox("Bulk", []);
  };

  it("offers the places whose scheme fits, best first, and moves the card on a press", async () => {
    const user = userEvent.setup();
    const { store } = await renderApp({
      at: "/",
      seed: async (seeded) => {
        await seedPlaces(seeded);
        await seeded.addCopy({ printingId: fixturePrintings[1]!.id, attributes });
      },
    });
    await user.press(await screen.findByRole("button", { name: "Open Lightning Bolt in Unfiled" }));
    expect(await screen.findByText("Suggested")).toBeOnTheScreen();
    const offered = screen
      .getAllByRole("button", { name: /^Move Lightning Bolt to .*, for / })
      .map((button) => button.props.accessibilityLabel as string);
    expect(offered).toEqual([
      "Move Lightning Bolt to Red commons, for Red · commons",
      "Move Lightning Bolt to Red, for Red",
    ]);

    await user.press(screen.getByRole("button", { name: offered[0]! }));
    await waitFor(async () => expect(await movedTo(store)).toMatchObject({ kind: "box" }));
    expect(screen.queryByText("Suggested")).toBeNull();
  });

  it("files into a binder's next pocket, and into the box section named for the colour", async () => {
    const user = userEvent.setup();
    const { store } = await renderApp({
      at: "/",
      seed: async (seeded) => {
        await seedPlaces(seeded);
        await seeded.addCopy({ printingId: fixturePrintings[2]!.id, attributes });
      },
    });
    await user.press(await screen.findByRole("button", { name: "Open Counterspell in Unfiled" }));
    await user.press(
      await screen.findByRole("button", {
        name: "Move Counterspell to Uncommons, Blue, for Uncommons",
      }),
    );
    const sections = (await store.readAll()).flatMap((event) =>
      event.type === "box.created" ? event.sections : [],
    );
    await waitFor(async () =>
      expect(await movedTo(store)).toMatchObject({ kind: "box", sectionId: sections[0]?.id }),
    );

    await user.press(await screen.findByRole("link", { name: "Open box Uncommons" }));
    await user.press(await screen.findByRole("button", { name: /Open Counterspell/ }));
    // Filed cards get no suggestions.
    expect(await screen.findByText("Move to")).toBeOnTheScreen();
    expect(screen.queryByText("Suggested")).toBeNull();
  });

  it("offers the places right after a card is added, a foil its Foils binder first (tracer F3)", async () => {
    const user = userEvent.setup();
    const { store } = await renderApp({
      at: "/add",
      seed: async (seeded) => {
        await seedPlaces(seeded);
        await seeded.createBinder("Foils", { kind: "foils" });
      },
    });
    await user.type(await screen.findByLabelText("Search cards"), "Lightning Bolt");
    await user.press(
      await screen.findByRole("button", { name: "Add Lightning Bolt (LEA) to Unfiled" }),
    );
    expect(
      await screen.findByText("Lightning Bolt is in Unfiled. It could go to:"),
    ).toBeOnTheScreen();
    expect(screen.queryByRole("button", { name: /to Foils/ })).toBeNull();
    await user.press(screen.getByRole("button", { name: "Move Lightning Bolt to Red, for Red" }));
    expect(
      await screen.findByText("Lightning Bolt is in Red, page 1, row 1, column 1."),
    ).toBeOnTheScreen();
    expect(await movedTo(store)).toMatchObject({ kind: "binder", page: 1 });
    expect(screen.queryByText(/It could go to/)).toBeNull();

    // The same card as a foil is offered the Foils binder before the others.
    await user.press(screen.getByRole("button", { name: "Change what new cards are" }));
    await user.press(screen.getByRole("button", { name: "New cards: Foil" }));
    await user.press(
      await screen.findByRole("button", { name: "Add Lightning Bolt (LEA) to Unfiled" }),
    );
    await screen.findByText("Lightning Bolt is in Unfiled. It could go to:");
    const offered = screen
      .getAllByRole("button", { name: /^Move Lightning Bolt to .*, for / })
      .map((button) => button.props.accessibilityLabel as string);
    expect(offered[0]).toBe("Move Lightning Bolt to Foils, for Foils");
    expect(offered).toHaveLength(3);
  });
});
