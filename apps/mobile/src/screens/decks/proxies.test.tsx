import { describe, expect, it, jest } from "@jest/globals";
import { FixtureCatalog, fixturePrintings } from "@mtg/core/fakes";
import { CardPrinting } from "@mtg/protocol";
import { screen, userEvent, waitFor } from "@testing-library/react-native";
import { go, renderApp, testDeps } from "../../testing/render-app.tsx";

const mockSaveTextFile = jest.fn<(name: string, mediaType: string, text: string) => void>();
jest.mock("../../save-file", () => ({
  canSaveFiles: true,
  saveTextFile: (name: string, mediaType: string, text: string) =>
    mockSaveTextFile(name, mediaType, text),
}));

const [sol, bolt, , , krenko] = fixturePrintings;
const attributes = { finish: "nonfoil", condition: "NM", language: "en" } as const;
const press = async (user: ReturnType<typeof userEvent.setup>, name: string) =>
  user.press(await screen.findByRole("button", { name }));

describe("proxies in decks (tracer C3)", () => {
  it("adds proxies to a built deck, counting them with a warning, and takes them out", async () => {
    const user = userEvent.setup();
    const { store } = await renderApp({
      seed: async (vault) => {
        const deckId = await vault.createDeck("Krenko", "commander");
        const to = { kind: "deck", deckId, part: "main" } as const;
        await vault.addCopy({ printingId: sol!.id, attributes, to });
      },
    });
    await go(user, "Open deck Krenko");
    expect(screen.queryByText(/^▲ Warning/)).toBeNull();
    await press(user, "Add a proxy to Krenko");
    await press(user, "Proxy for: commander");
    const search = screen.getByLabelText("Search all cards for a proxy in Krenko");
    await user.type(search, "Krenko");
    await press(user, `Add Krenko, Mob Boss (${krenko!.set.toUpperCase()}) to Krenko as a proxy`);
    expect(await screen.findByText("▲ Warning: 1 proxy")).toBeOnTheScreen();
    expect(screen.getByText("▲ Proxy, commander")).toBeOnTheScreen();
    expect(screen.queryByText(/^No commander yet/)).toBeNull();

    await press(user, "Proxy for: Deck");
    await user.clear(search);
    await user.type(search, "bolt");
    await press(user, "Add Lightning Bolt (LEA) to Krenko as a proxy");
    await press(user, "Add Lightning Bolt (LEA) to Krenko as a proxy");
    expect(await screen.findByText("▲ Warning: 3 proxies")).toBeOnTheScreen();
    expect(screen.getByText("Commander · 3/99")).toBeOnTheScreen();
    // Two of a card is one too many in Commander, proxies or not.
    expect(screen.getByText("● Illegal: more copies than the format allows")).toBeOnTheScreen();
    expect(screen.getByRole("heading", { name: "Instants 2" })).toBeOnTheScreen();

    await press(user, "Download Krenko as Text");
    expect(mockSaveTextFile.mock.calls.at(-1)?.[2]).toContain("2 Lightning Bolt");
    await press(user, "Remove a proxy of Lightning Bolt from Krenko");
    expect(await screen.findByText("Commander · 2/99")).toBeOnTheScreen();
    expect((await store.readAll()).at(-1)?.type).toBe("deck.proxy.removed");
  });

  it("lets a proxy stand in for a missing card of a list deck", async () => {
    const user = userEvent.setup();
    await renderApp({
      seed: async (vault) => {
        const deckId = await vault.createDeck("Burn", "vintage", "list");
        await vault.listCard(deckId, bolt!.id);
        await vault.listCard(deckId, bolt!.id);
      },
    });
    await go(user, "Open deck Burn");
    expect(await screen.findByText("Vintage · 2/60 · 2 missing")).toBeOnTheScreen();
    await press(user, "Use a proxy of Lightning Bolt in Burn");
    expect(await screen.findByText("Vintage · 2/60 · 1 missing")).toBeOnTheScreen();
    expect(
      screen.getByRole("button", { name: "Add 1 not owned to the wishlist" }),
    ).toBeOnTheScreen();
    await press(user, "Use a proxy of Lightning Bolt in Burn");
    expect(await screen.findByText("Vintage · 2/60")).toBeOnTheScreen();
    expect(screen.getByText("▲ Warning: 2 proxies")).toBeOnTheScreen();
    expect(screen.queryByRole("button", { name: /not owned to the wishlist$/ })).toBeNull();
    await press(user, "Take Burn apart");
    await press(user, "Take it apart");
    expect(await screen.findByText("Vintage · 2/60 · 2 missing")).toBeOnTheScreen();
  });
});

describe("a deck's tokens (tracer F6)", () => {
  /** A made-up token (rule S4). */
  const goblin = CardPrinting.parse({
    id: "00000000-0000-4000-8000-00000000a009",
    oracleId: "00000000-0000-4000-8000-00000000b009",
    name: "Test Goblin",
    set: "tst",
    collectorNumber: "9",
    rarity: "common",
    releasedAt: "2026-01-01",
  });
  const deps = () => ({
    ...testDeps(),
    catalog: new FixtureCatalog([...fixturePrintings, goblin], "fixture", {
      [goblin.oracleId]: { typeLine: "Token Creature — Goblin", text: "" },
    }),
  });

  it("links one token to two decks without owning more of it, and takes a link off", async () => {
    const user = userEvent.setup();
    const { store } = await renderApp({
      deps: deps(),
      seed: async (vault) => {
        await vault.createDeck("Krenko", "commander");
        const other = await vault.createDeck("Burn", "modern");
        await vault.linkToken(other, goblin.id);
        await vault.addCopy({ printingId: goblin.id, attributes });
      },
    });
    await go(user, "Open deck Krenko");
    expect(screen.queryByRole("heading", { name: /^Tokens/ })).toBeNull();
    await press(user, "Link a token to Krenko");
    const search = screen.getByLabelText("Search tokens for Krenko");
    // Only tokens are found: a card that is none is not offered.
    await user.type(search, "bolt");
    expect(screen.queryByRole("button", { name: /^Add Lightning Bolt/ })).toBeNull();
    await user.clear(search);
    await user.type(search, "goblin");
    await press(user, "Add Test Goblin (TST) to the tokens of Krenko");
    expect(await screen.findByRole("heading", { name: "Tokens (1)" })).toBeOnTheScreen();
    expect(screen.getByText("You have 1")).toBeOnTheScreen();
    // Still one owned copy, in Unfiled: the link moved nothing.
    const events = await store.readAll();
    expect(events.filter((event) => event.type === "copy.moved")).toEqual([]);

    await press(user, "Take Test Goblin off the tokens of Krenko");
    await waitFor(() => expect(screen.queryByRole("heading", { name: /^Tokens/ })).toBeNull());
  });
});
