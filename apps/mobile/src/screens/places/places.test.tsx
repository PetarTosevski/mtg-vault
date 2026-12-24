import { describe, expect, it, jest } from "@jest/globals";
import { Vault } from "@mtg/core";
import type { VaultDeps } from "@mtg/core";
import {
  FixtureCatalog,
  InMemoryEventStore,
  ManualClock,
  SequentialIds,
  fixturePrintings,
} from "@mtg/core/fakes";
import { render, screen, userEvent, within } from "@testing-library/react-native";
import { SafeAreaProvider } from "react-native-safe-area-context";
import { AccountContext } from "../../account-context.tsx";
import { VaultProvider } from "../../vault-context.tsx";
import { VaultScreen } from "../VaultScreen.tsx";
import { Text } from "react-native";

const readyCatalog = {
  current: () => ({ state: "ready", version: "fixture" }) as const,
  onChange: () => () => undefined,
};

const sol = fixturePrintings[0]!;
const nm = { finish: "nonfoil", condition: "NM", language: "en" } as const;

async function renderWithCards(count: number) {
  const store = new InMemoryEventStore();
  const deps: VaultDeps = {
    store,
    catalog: new FixtureCatalog(fixturePrintings),
    clock: new ManualClock(),
    ids: new SequentialIds(),
  };
  // Cards already in Unfiled, added through the real domain.
  const seed = await Vault.open({ ...deps, ids: new SequentialIds(500) });
  for (let n = 0; n < count; n++) await seed.addCopy({ printingId: sol.id, attributes: nm });
  await render(
    <SafeAreaProvider
      initialMetrics={{
        frame: { x: 0, y: 0, width: 390, height: 844 },
        insets: { top: 0, left: 0, right: 0, bottom: 0 },
      }}
    >
      <AccountContext
        value={{
          pendingChanges: () => Promise.resolve(0),
          signOut: jest.fn(() => Promise.resolve()),
        }}
      >
        <VaultProvider
          services={Promise.resolve({
            deps,
            onExternalChange: () => () => undefined,
            onRefused: () => () => undefined,
            catalogStatus: readyCatalog,
            device: { pendingChanges: () => Promise.resolve(0), erase: () => Promise.resolve() },
            close: () => {},
          })}
          loading={<Text>Loading</Text>}
          failed={<Text>Could not open</Text>}
        >
          <VaultScreen />
        </VaultProvider>
      </AccountContext>
    </SafeAreaProvider>,
  );
  return store;
}

async function createBinder(user: ReturnType<typeof userEvent.setup>, name: string) {
  await user.press(await screen.findByRole("button", { name: "New binder or box" }));
  await user.type(await screen.findByLabelText("Name"), name);
  await user.press(screen.getByRole("button", { name: "Create" }));
  await screen.findByRole("button", { name: `Open binder ${name}` });
}

describe("binders, boxes and moving cards", () => {
  it("creates a binder and moves a card from Unfiled into a pocket", async () => {
    const user = userEvent.setup();
    const store = await renderWithCards(1);
    await createBinder(user, "Rares");
    await user.press(await screen.findByRole("button", { name: "Open Sol Ring in Unfiled" }));
    await user.press(await screen.findByRole("button", { name: "Page 1, row 2, column 3: empty" }));

    expect(await screen.findByLabelText("Unfiled: 0 cards")).toBeOnTheScreen();
    await user.press(screen.getByRole("button", { name: "Open binder Rares" }));
    expect(
      await screen.findByRole("button", { name: "Page 1, row 2, column 3: Sol Ring" }),
    ).toBeOnTheScreen();
    expect((await store.readAll()).map((e) => e.type)).toContain("copy.moved");
  });

  it("offers a swap for a taken pocket, and the two cards trade places", async () => {
    const user = userEvent.setup();
    const store = await renderWithCards(2);
    await createBinder(user, "Rares");
    const [first] = await screen.findAllByRole("button", { name: "Open Sol Ring in Unfiled" });
    await user.press(first!);
    await user.press(await screen.findByRole("button", { name: "Page 1, row 1, column 1: empty" }));
    expect(await screen.findByLabelText("Unfiled: 1 card")).toBeOnTheScreen();

    await user.press(await screen.findByRole("button", { name: "Open Sol Ring in Unfiled" }));
    await user.press(
      await screen.findByRole("button", { name: "Page 1, row 1, column 1: Sol Ring" }),
    );
    expect(await screen.findByText("Swap with Sol Ring?")).toBeOnTheScreen();
    await user.press(screen.getByRole("button", { name: "Swap" }));

    expect(await screen.findByLabelText("Unfiled: 1 card")).toBeOnTheScreen();
    const types = (await store.readAll()).map((e) => e.type);
    expect(types.filter((t) => t === "copies.swapped")).toHaveLength(1);
  });

  it("creates a box with the colour sections and files a card into one", async () => {
    const user = userEvent.setup();
    await renderWithCards(1);
    await user.press(await screen.findByRole("button", { name: "New binder or box" }));
    await user.press(screen.getByRole("button", { name: "Box" }));
    await user.type(screen.getByLabelText("Name"), "Bulk");
    expect(
      screen.getByText("White, Blue, Black, Red, Green, Colourless, Multicolour"),
    ).toBeOnTheScreen();
    await user.press(screen.getByRole("button", { name: "Create" }));

    await user.press(await screen.findByRole("button", { name: "Open Sol Ring in Unfiled" }));
    await user.press(await screen.findByRole("button", { name: "Bulk" }));
    await user.press(await screen.findByRole("button", { name: "Into Bulk, Blue" }));

    await user.press(await screen.findByRole("button", { name: "Open box Bulk" }));
    const blue = await screen.findByText("Blue · 1");
    expect(blue).toBeOnTheScreen();
    expect(screen.getByRole("button", { name: "Open Sol Ring in Bulk, Blue" })).toBeOnTheScreen();
    expect(within(screen.getByLabelText("Unfiled: 0 cards")).getByText("0")).toBeOnTheScreen();
  });
});

describe("taking out a card added by mistake (tracer 7a)", () => {
  it("asks first, takes the card out of Unfiled, and Undo puts it back", async () => {
    const user = userEvent.setup();
    const store = await renderWithCards(1);
    await user.press(await screen.findByRole("button", { name: "Open Sol Ring in Unfiled" }));
    await user.press(await screen.findByRole("button", { name: "Sol Ring was added by mistake" }));
    expect(await screen.findByText("Take Sol Ring out?")).toBeOnTheScreen();
    // Back changes nothing.
    await user.press(screen.getByRole("button", { name: "Back" }));
    await user.press(await screen.findByRole("button", { name: "Sol Ring was added by mistake" }));
    await user.press(await screen.findByRole("button", { name: "Take out Sol Ring" }));

    expect(await screen.findByLabelText("Unfiled: 0 cards")).toBeOnTheScreen();
    expect(screen.getByRole("status")).toHaveTextContent("Sol Ring taken out (added by mistake).");
    await user.press(
      screen.getByRole("button", { name: "Undo: Sol Ring taken out (added by mistake)." }),
    );
    expect(await screen.findByLabelText("Unfiled: 1 card")).toBeOnTheScreen();
    expect(screen.queryByRole("status")).toBeNull();
    expect((await store.readAll()).map((e) => e.type).slice(-2)).toEqual([
      "copy.removed",
      "copy.restored",
    ]);
  });

  it("takes a card out of its pocket, which stays empty", async () => {
    const user = userEvent.setup();
    await renderWithCards(1);
    await createBinder(user, "Rares");
    await user.press(await screen.findByRole("button", { name: "Open Sol Ring in Unfiled" }));
    await user.press(await screen.findByRole("button", { name: "Page 1, row 1, column 2: empty" }));
    await user.press(await screen.findByRole("button", { name: "Open binder Rares" }));
    await user.press(
      await screen.findByRole("button", { name: "Page 1, row 1, column 2: Sol Ring" }),
    );
    await user.press(await screen.findByRole("button", { name: "Sol Ring was added by mistake" }));
    expect(await screen.findByText(/Its pocket stays empty/)).toBeOnTheScreen();
    await user.press(screen.getByRole("button", { name: "Take out Sol Ring" }));

    expect(
      await screen.findByRole("button", { name: "Page 1, row 1, column 2: empty" }),
    ).toBeOnTheScreen();
    expect(screen.getByLabelText("Unfiled: 0 cards")).toBeOnTheScreen();
  });

  it("dismisses the notice without undoing", async () => {
    const user = userEvent.setup();
    await renderWithCards(1);
    await user.press(await screen.findByRole("button", { name: "Open Sol Ring in Unfiled" }));
    await user.press(await screen.findByRole("button", { name: "Sol Ring was added by mistake" }));
    await user.press(await screen.findByRole("button", { name: "Take out Sol Ring" }));
    await user.press(await screen.findByRole("button", { name: "Dismiss the notice" }));
    expect(screen.queryByRole("status")).toBeNull();
    expect(screen.getByLabelText("Unfiled: 0 cards")).toBeOnTheScreen();
  });
});

describe("a card leaves the collection (tracer 7b)", () => {
  it("records a sale with a price in euros and a buyer, and Undo brings it back", async () => {
    const user = userEvent.setup();
    const store = await renderWithCards(1);
    await user.press(await screen.findByRole("button", { name: "Open Sol Ring in Unfiled" }));
    await user.press(await screen.findByRole("button", { name: "Sold Sol Ring" }));
    await user.type(screen.getByLabelText("Price in euros (optional)"), "twelve");
    await user.press(screen.getByRole("button", { name: "Record sale of Sol Ring" }));
    expect(await screen.findByRole("alert")).toHaveTextContent(/like 12\.50/);
    expect(screen.getByLabelText("Unfiled: 1 card")).toBeOnTheScreen();

    await user.clear(screen.getByLabelText("Price in euros (optional)"));
    await user.type(screen.getByLabelText("Price in euros (optional)"), "12,5");
    await user.type(screen.getByLabelText("Buyer (optional)"), "Marko");
    await user.press(screen.getByRole("button", { name: "Record sale of Sol Ring" }));

    expect(await screen.findByLabelText("Unfiled: 0 cards")).toBeOnTheScreen();
    expect(screen.getByRole("status")).toHaveTextContent("Sol Ring sold for €12.50 to Marko.");
    const sale = (await store.readAll()).at(-1);
    expect(sale).toMatchObject({
      type: "copy.removed",
      removal: { kind: "sold", price: { amount: 1250, currency: "EUR" }, buyer: "Marko" },
    });
    await user.press(
      screen.getByRole("button", { name: "Undo: Sol Ring sold for €12.50 to Marko." }),
    );
    expect(await screen.findByLabelText("Unfiled: 1 card")).toBeOnTheScreen();
  });

  it("records a sale with no price or buyer", async () => {
    const user = userEvent.setup();
    await renderWithCards(1);
    await user.press(await screen.findByRole("button", { name: "Open Sol Ring in Unfiled" }));
    await user.press(await screen.findByRole("button", { name: "Sold Sol Ring" }));
    await user.press(screen.getByRole("button", { name: "Record sale of Sol Ring" }));
    expect(await screen.findByRole("status")).toHaveTextContent("Sol Ring sold.");
  });

  it("records a card as lost or damaged", async () => {
    const user = userEvent.setup();
    await renderWithCards(1);
    await user.press(await screen.findByRole("button", { name: "Open Sol Ring in Unfiled" }));
    await user.press(await screen.findByRole("button", { name: "Sol Ring is lost or damaged" }));
    await user.press(await screen.findByRole("button", { name: "Record as lost or damaged" }));
    expect(await screen.findByLabelText("Unfiled: 0 cards")).toBeOnTheScreen();
    expect(screen.getByRole("status")).toHaveTextContent("Sol Ring recorded as lost or damaged.");
  });

  it("trades a card for others, which land in From Trade; Undo reverses the whole trade", async () => {
    const user = userEvent.setup();
    const store = await renderWithCards(1);
    await user.press(await screen.findByRole("button", { name: "Open Sol Ring in Unfiled" }));
    await user.press(await screen.findByRole("button", { name: "Traded Sol Ring" }));
    expect(screen.getByRole("button", { name: "Record trade of Sol Ring" })).toBeDisabled();

    await user.type(screen.getByLabelText("Search cards you got"), "Counterspell");
    await user.press(
      await screen.findByRole("button", { name: "Add Counterspell (MH2) to the trade" }),
    );
    await user.clear(screen.getByLabelText("Search cards you got"));
    await user.type(screen.getByLabelText("Search cards you got"), "Lightning Bolt");
    await user.press(
      await screen.findByRole("button", { name: "Add Lightning Bolt (LEA) to the trade" }),
    );
    await user.press(
      await screen.findByRole("button", { name: "Remove Lightning Bolt (LEA 161) from the trade" }),
    );
    await user.press(
      await screen.findByRole("button", { name: "Add Lightning Bolt (LEA) to the trade" }),
    );
    await user.press(screen.getByRole("button", { name: "Record trade of Sol Ring" }));

    expect(await screen.findByText("From Trade · 2")).toBeOnTheScreen();
    expect(screen.getByLabelText("Unfiled: 0 cards")).toBeOnTheScreen();
    expect(screen.getByRole("status")).toHaveTextContent(
      "Sol Ring traded for Counterspell, Lightning Bolt.",
    );
    expect((await store.readAll()).at(-1)?.type).toBe("trade.made");

    await user.press(
      screen.getByRole("button", {
        name: "Undo: Sol Ring traded for Counterspell, Lightning Bolt.",
      }),
    );
    expect(await screen.findByLabelText("Unfiled: 1 card")).toBeOnTheScreen();
    expect(screen.queryByText(/From Trade ·/)).toBeNull();
  });

  it("files a card from From Trade like any other", async () => {
    const user = userEvent.setup();
    await renderWithCards(1);
    await user.press(await screen.findByRole("button", { name: "Open Sol Ring in Unfiled" }));
    await user.press(await screen.findByRole("button", { name: "Traded Sol Ring" }));
    await user.type(screen.getByLabelText("Search cards you got"), "Counterspell");
    await user.press(
      await screen.findByRole("button", { name: "Add Counterspell (MH2) to the trade" }),
    );
    await user.press(screen.getByRole("button", { name: "Record trade of Sol Ring" }));
    await user.press(
      await screen.findByRole("button", { name: "Open Counterspell in From Trade" }),
    );
    expect(screen.getByText("Now: From Trade")).toBeOnTheScreen();
    await user.press(screen.getByRole("button", { name: "Unfiled" }));
    expect(await screen.findByLabelText("Unfiled: 1 card")).toBeOnTheScreen();
    expect(screen.queryByText(/From Trade ·/)).toBeNull();
  });
});

async function createDeck(
  user: ReturnType<typeof userEvent.setup>,
  format: string,
  name: string,
  kind: "Built" | "List" = "Built",
) {
  await user.press(await screen.findByRole("button", { name: "New deck" }));
  expect(screen.queryByRole("button", { name: `${kind} deck` })).toBeNull(); // the format comes first
  await user.press(screen.getByRole("button", { name: format }));
  expect(screen.queryByLabelText("Deck name")).toBeNull(); // then built or list
  await user.press(screen.getByRole("button", { name: `${kind} deck` }));
  await user.type(screen.getByLabelText("Deck name"), name);
  await user.press(screen.getByRole("button", { name: "Create deck" }));
}

describe("built decks (tracer 8)", () => {
  it("finds owned cards with their place, and one tap brings one in", async () => {
    const user = userEvent.setup();
    const store = await renderWithCards(2);
    await createDeck(user, "Modern", "Burn");
    expect(await screen.findByText("Modern · 0/60")).toBeOnTheScreen();

    await user.type(screen.getByLabelText("Search cards you own"), "sol");
    expect(await screen.findByText("Sol Ring ×2")).toBeOnTheScreen();
    const add = { name: "Add Sol Ring from Unfiled to Burn" };
    await user.press(screen.getByRole("button", add));
    expect(await screen.findByText("Modern · 1/60")).toBeOnTheScreen();
    expect(screen.getByLabelText("Unfiled: 1 card")).toBeOnTheScreen();
    await user.press(screen.getByRole("button", add));
    expect(await screen.findByText("Modern · 2/60")).toBeOnTheScreen();
    expect(screen.getByText("You own no other cards matching “sol”.")).toBeOnTheScreen();
    const moves = (await store.readAll()).filter((e) => e.type === "copy.moved");
    expect(new Set(moves.map((e) => e.copyId)).size).toBe(2);
  });

  it("moves a card into a deck and back out from its panel", async () => {
    const user = userEvent.setup();
    await renderWithCards(1);
    await createDeck(user, "Commander", "Azula");
    await user.press(await screen.findByRole("button", { name: "Open Sol Ring in Unfiled" }));
    await user.press(await screen.findByRole("button", { name: "Into deck Azula" }));
    expect(await screen.findByText("Commander · 1/99")).toBeOnTheScreen();
    expect(screen.getByLabelText("Unfiled: 0 cards")).toBeOnTheScreen();

    await user.press(screen.getByRole("button", { name: "Open Sol Ring in Azula" }));
    expect(screen.getByText("Now: Azula")).toBeOnTheScreen();
    expect(screen.queryByRole("button", { name: "Into deck Azula" })).toBeNull();
    await user.press(screen.getByRole("button", { name: "Unfiled" }));
    expect(await screen.findByText("No cards in this deck yet.")).toBeOnTheScreen();
    expect(screen.getByLabelText("Unfiled: 1 card")).toBeOnTheScreen();
  });

  it("shows a plain count for a casual deck", async () => {
    const user = userEvent.setup();
    await renderWithCards(0);
    await createDeck(user, "Casual", "Kitchen table");
    expect(await screen.findByText("Casual · 0 cards")).toBeOnTheScreen();
  });
});

describe("the commander and the deck's signs (tracer 8b)", () => {
  async function addBySearch(user: ReturnType<typeof userEvent.setup>, query: string, add: string) {
    await user.clear(screen.getByLabelText("Search cards"));
    await user.type(screen.getByLabelText("Search cards"), query);
    await user.press(await screen.findByRole("button", { name: add }));
  }

  it("makes a card the commander, shows it as the face, and signs the cards that break the rules", async () => {
    const user = userEvent.setup();
    await renderWithCards(2);
    await addBySearch(user, "Krenko", "Add Krenko, Mob Boss (FDN) to Unfiled");
    await addBySearch(user, "Counterspell", "Add Counterspell (MH2) to Unfiled");
    await addBySearch(user, "Bolt", "Add Lightning Bolt (LEA) to Unfiled");
    await createDeck(user, "Commander", "Krenko");
    expect(
      await screen.findByText(
        "No commander yet: open a card in this deck to make it the commander.",
      ),
    ).toBeOnTheScreen();
    await user.type(screen.getByLabelText("Search cards you own"), "o");
    for (const add of [
      "Add Krenko, Mob Boss from Unfiled to Krenko",
      "Add Counterspell from Unfiled to Krenko",
      "Add Lightning Bolt from Unfiled to Krenko",
      "Add Sol Ring from Unfiled to Krenko",
      "Add Sol Ring from Unfiled to Krenko",
    ])
      await user.press(await screen.findByRole("button", { name: add }));
    expect(await screen.findByText("Commander · 5/99")).toBeOnTheScreen();
    // No commander yet: only the extra Sol Ring is signed.
    expect(screen.getByText("● Illegal: more copies than the format allows")).toBeOnTheScreen();
    expect(screen.queryByText("● Illegal: outside the colours of the commander")).toBeNull();

    await user.press(screen.getByRole("button", { name: "Open Krenko, Mob Boss in Krenko" }));
    await user.press(screen.getByRole("button", { name: "Make Krenko, Mob Boss the commander" }));
    expect(
      await screen.findByRole("button", { name: "Open Krenko, Mob Boss, commander of Krenko" }),
    ).toBeOnTheScreen();
    expect(screen.getByText("Commander · 4/99")).toBeOnTheScreen();
    // Counterspell is blue; Krenko and Lightning Bolt are red.
    expect(screen.getAllByText("● Illegal: outside the colours of the commander")).toHaveLength(1);
    expect(screen.getAllByText("● Illegal: more copies than the format allows")).toHaveLength(1);
  });

  it("warns about a second commander that cannot be one, and moves it back", async () => {
    const user = userEvent.setup();
    await renderWithCards(0);
    await addBySearch(user, "Krenko", "Add Krenko, Mob Boss (FDN) to Unfiled");
    await addBySearch(user, "Bolt", "Add Lightning Bolt (LEA) to Unfiled");
    await createDeck(user, "Commander", "Krenko");
    await user.type(await screen.findByLabelText("Search cards you own"), "o");
    await user.press(
      await screen.findByRole("button", { name: "Add Krenko, Mob Boss from Unfiled to Krenko" }),
    );
    await user.press(
      await screen.findByRole("button", { name: "Add Lightning Bolt from Unfiled to Krenko" }),
    );
    await user.press(screen.getByRole("button", { name: "Open Krenko, Mob Boss in Krenko" }));
    await user.press(screen.getByRole("button", { name: "Make Krenko, Mob Boss the commander" }));
    await user.press(await screen.findByRole("button", { name: "Open Lightning Bolt in Krenko" }));
    await user.press(
      screen.getByRole("button", { name: "Add Lightning Bolt as a second commander" }),
    );

    expect(await screen.findByText("Commander · 0/98")).toBeOnTheScreen();
    expect(screen.getByText("▲ Warning: can't be a commander")).toBeOnTheScreen();
    expect(screen.getAllByText("▲ Warning: these commanders can't be used together")).toHaveLength(
      2,
    );

    await user.press(
      screen.getByRole("button", { name: "Open Lightning Bolt, commander of Krenko" }),
    );
    expect(screen.getByText("Now: Krenko, commander")).toBeOnTheScreen();
    await user.press(
      screen.getByRole("button", {
        name: "Move Lightning Bolt from the commander slot to the deck's cards",
      }),
    );
    expect(await screen.findByText("Commander · 1/99")).toBeOnTheScreen();
    expect(screen.queryByText(/Warning/)).toBeNull();
  });

  it("replaces the commander: the two cards swap places", async () => {
    const user = userEvent.setup();
    await renderWithCards(1);
    await addBySearch(user, "Krenko", "Add Krenko, Mob Boss (FDN) to Unfiled");
    await createDeck(user, "Commander", "Krenko");
    await user.type(await screen.findByLabelText("Search cards you own"), "o");
    await user.press(
      await screen.findByRole("button", { name: "Add Krenko, Mob Boss from Unfiled to Krenko" }),
    );
    await user.press(
      await screen.findByRole("button", { name: "Add Sol Ring from Unfiled to Krenko" }),
    );
    await user.press(screen.getByRole("button", { name: "Open Sol Ring in Krenko" }));
    await user.press(screen.getByRole("button", { name: "Make Sol Ring the commander" }));
    await user.press(
      await screen.findByRole("button", { name: "Open Krenko, Mob Boss in Krenko" }),
    );
    await user.press(
      screen.getByRole("button", {
        name: "Make Krenko, Mob Boss the commander instead of Sol Ring",
      }),
    );
    expect(
      await screen.findByRole("button", { name: "Open Krenko, Mob Boss, commander of Krenko" }),
    ).toBeOnTheScreen();
    expect(screen.getByRole("button", { name: "Open Sol Ring in Krenko" })).toBeOnTheScreen();
  });
});

describe("list decks (tracer 8c)", () => {
  async function list(
    user: ReturnType<typeof userEvent.setup>,
    field: string,
    query: string,
    add: string,
  ) {
    await user.clear(screen.getByLabelText(field));
    await user.type(screen.getByLabelText(field), query);
    await user.press(await screen.findByRole("button", { name: add }));
  }
  const toList = "Search all cards to list in Goblins";

  it("lists cards from the whole card list, shows the missing ones with where your others are, and brings one in with a tap", async () => {
    const user = userEvent.setup();
    const store = await renderWithCards(1);
    await createDeck(user, "Commander", "Goblins", "List");
    expect(await screen.findByText("Commander · 0/99")).toBeOnTheScreen();
    expect(screen.getByText("No cards on this list yet.")).toBeOnTheScreen();
    expect(screen.queryByLabelText("Search cards you own")).toBeNull();

    await list(user, toList, "Bolt", "Add Lightning Bolt (LEA) to Goblins");
    await list(user, toList, "Bolt", "Add Lightning Bolt (LEA) to Goblins");
    await list(user, toList, "Sol", "Add Sol Ring (CMM) to Goblins");
    expect(await screen.findByText("Commander · 3/99 · 3 missing")).toBeOnTheScreen();
    expect(await screen.findByText("Lightning Bolt ×2")).toBeOnTheScreen();
    expect(screen.getByText("You have no other copy of it.")).toBeOnTheScreen();
    expect(screen.getByText("In Unfiled")).toBeOnTheScreen();
    expect(screen.getByRole("button", { name: "Open deck Goblins" })).toHaveTextContent(
      "Goblins · 3",
    );

    await user.press(
      screen.getByRole("button", { name: "Bring Sol Ring from Unfiled into Goblins" }),
    );
    expect(await screen.findByText("Commander · 3/99 · 2 missing")).toBeOnTheScreen();
    expect(screen.getByRole("button", { name: "Open Sol Ring in Goblins" })).toBeOnTheScreen();
    expect(screen.getByLabelText("Unfiled: 0 cards")).toBeOnTheScreen();

    const events = await store.readAll();
    expect(events.find((e) => e.type === "deck.created")).toMatchObject({ deckKind: "list" });
    const lines = events.filter((e) => e.type === "deck.line.added");
    expect(lines.map((e) => e.oracleId)).toEqual([
      fixturePrintings[1]!.oracleId,
      fixturePrintings[1]!.oracleId,
      sol.oracleId,
    ]);
    expect(events.at(-1)?.type).toBe("copy.moved");
  });

  it("names where a missing card's copy is, in a binder or another deck", async () => {
    const user = userEvent.setup();
    await renderWithCards(1);
    await createBinder(user, "Rares");
    await user.press(await screen.findByRole("button", { name: "Open Sol Ring in Unfiled" }));
    await user.press(await screen.findByRole("button", { name: "Page 1, row 2, column 3: empty" }));
    await createDeck(user, "Casual", "Goblins", "List");
    await list(user, toList, "Sol", "Add Sol Ring (CMM) to Goblins");
    expect(await screen.findByText("In Rares, page 1, row 2, column 3")).toBeOnTheScreen();
    await user.press(screen.getByRole("button", { name: "Close deck Goblins" }));

    await createDeck(user, "Casual", "Azula");
    await user.type(await screen.findByLabelText("Search cards you own"), "sol");
    await user.press(
      await screen.findByRole("button", {
        name: "Add Sol Ring from Rares, page 1, row 2, column 3 to Azula",
      }),
    );
    await user.press(screen.getByRole("button", { name: "Open deck Goblins" }));
    expect(await screen.findByText("In deck Azula")).toBeOnTheScreen();
    await user.press(
      screen.getByRole("button", { name: "Bring Sol Ring from deck Azula into Goblins" }),
    );
    expect(await screen.findByText("Casual · 1 card")).toBeOnTheScreen();
    expect(screen.queryByText("○ Missing")).toBeNull();
  });

  it("lists a commander, and signs missing cards like real ones", async () => {
    const user = userEvent.setup();
    await renderWithCards(0);
    await createDeck(user, "Commander", "Goblins", "List");
    expect(
      await screen.findByText("No commander yet: search all cards below to list one."),
    ).toBeOnTheScreen();
    await list(
      user,
      "Search all cards for the commander of Goblins",
      "Krenko",
      "Add Krenko, Mob Boss (FDN) to the commander slot of Goblins",
    );
    await list(user, toList, "Counterspell", "Add Counterspell (MH2) to Goblins");
    expect(await screen.findByText("○ Missing commander")).toBeOnTheScreen();
    expect(await screen.findByText("Commander · 1/99 · 2 missing")).toBeOnTheScreen();
    // Counterspell is blue; Krenko is red.
    expect(
      await screen.findByText("● Illegal: outside the colours of the commander"),
    ).toBeOnTheScreen();
  });

  it("takes a missing card off the list", async () => {
    const user = userEvent.setup();
    const store = await renderWithCards(0);
    await createDeck(user, "Modern", "Burn", "List");
    await list(
      user,
      "Search all cards to list in Burn",
      "Bolt",
      "Add Lightning Bolt (LEA) to Burn",
    );
    await user.press(
      await screen.findByRole("button", { name: "Take Lightning Bolt off the list of Burn" }),
    );
    expect(await screen.findByText("No cards on this list yet.")).toBeOnTheScreen();
    expect((await store.readAll()).at(-1)?.type).toBe("deck.line.removed");
  });

  it("leaves the commander choices to the list in a list deck", async () => {
    const user = userEvent.setup();
    await renderWithCards(1);
    await createDeck(user, "Commander", "Goblins", "List");
    await user.press(await screen.findByRole("button", { name: "Open Sol Ring in Unfiled" }));
    await user.press(await screen.findByRole("button", { name: "Into deck Goblins" }));
    await user.press(await screen.findByRole("button", { name: "Open Sol Ring in Goblins" }));
    expect(screen.getByText("Now: Goblins")).toBeOnTheScreen();
    expect(screen.queryByRole("button", { name: "Make Sol Ring the commander" })).toBeNull();
    await user.press(screen.getByRole("button", { name: "Close Sol Ring" }));
    expect(screen.getByText("In this deck, not on the list")).toBeOnTheScreen();
    expect(screen.getByText("Commander · 1/99")).toBeOnTheScreen();
  });
});
