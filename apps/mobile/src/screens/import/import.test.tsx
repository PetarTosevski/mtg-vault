import { afterEach, beforeEach, describe, expect, it, jest } from "@jest/globals";
import { VaultError } from "@mtg/core";
import type { Vault } from "@mtg/core";
import { fixturePrintings } from "@mtg/core/fakes";
import { screen, userEvent } from "@testing-library/react-native";
import type { LoadDeck } from "../../load-deck.ts";
import { go, renderApp, testDeps, testServices } from "../../testing/render-app.tsx";

const mockPick = jest.fn<() => Promise<{ name: string; text: string } | null>>();
jest.mock("../../pick-file", () => ({ canPickFiles: true, pickTextFile: () => mockPick() }));

const [sol, leaBolt] = fixturePrintings;
const nm = { finish: "nonfoil", condition: "NM", language: "en" } as const;

async function show(seed?: (vault: Vault) => Promise<void>) {
  await renderApp({ at: "/import", ...(seed ? { seed } : {}) });
  await screen.findByRole("button", { name: "Choose a file" });
}

/** Picks a file with this text, as the browser's dialog would hand it over. */
async function open(user: ReturnType<typeof userEvent.setup>, text: string) {
  await go(user, "Import a list");
  mockPick.mockResolvedValueOnce({ name: "list.txt", text });
  await user.press(await screen.findByRole("button", { name: "Choose a file" }));
}
const press = async (user: ReturnType<typeof userEvent.setup>, name: string) =>
  user.press(await screen.findByRole("button", { name }));

describe("importing a deck (tracer I2)", () => {
  const LIST = "3 Lightning Bolt\n1 Sol Ring\n";
  /** One loose Bolt and a Sol Ring in another deck. */
  const owned = async (vault: Vault) => {
    await vault.addCopy({ printingId: leaBolt!.id, attributes: nm });
    const deckId = await vault.createDeck("Azula", "vintage");
    await vault.addCopy({
      printingId: sol!.id,
      attributes: nm,
      to: { kind: "deck", deckId, part: "main" },
    });
  };
  const nameIt = async (user: ReturnType<typeof userEvent.setup>) => {
    await user.type(await screen.findByLabelText("Name of the imported deck"), "Burn");
    await press(user, "Import as Vintage");
  };

  it("makes a list deck of cards already in the vault, adding none", async () => {
    const user = userEvent.setup();
    await show(owned);
    await open(user, LIST);
    await nameIt(user);
    await press(user, "Yes, all of them are in my vault");
    await press(user, "Import the deck");
    await press(user, "Show the decklist");
    expect(await screen.findByText("Vintage · 4/60 · 4 missing")).toBeOnTheScreen();
    await go(user, "Add cards");
    expect(await screen.findByRole("button", { name: "Unfiled: 1 card" })).toBeOnTheScreen();
  });

  it("makes a built deck of new cards, and sending the list again adds only the difference", async () => {
    const user = userEvent.setup();
    await show(owned);
    await open(user, LIST);
    await nameIt(user);
    await press(user, "No, they are new cards");
    await press(user, "Import the deck");
    await press(user, "Show the decklist");
    expect(await screen.findByText("Vintage · 4/60")).toBeOnTheScreen();
    await go(user, "Add cards");
    expect(await screen.findByRole("button", { name: "Unfiled: 1 card" })).toBeOnTheScreen();

    await open(user, `${LIST}2 Counterspell\n`);
    await user.type(await screen.findByLabelText("Name of the imported deck"), "burn");
    expect(screen.getByRole("button", { name: "Add what Burn lacks" })).toBeSelected();
    expect(screen.getByText(/^2 cards to add/)).toBeOnTheScreen();
    await press(user, "No, they are new cards");
    await press(user, "Import the deck");
    await press(user, "Show the decklist");
    expect(await screen.findByText("Vintage · 6/60")).toBeOnTheScreen();

    await open(user, `${LIST}2 Counterspell\n`);
    await user.type(await screen.findByLabelText("Name of the imported deck"), "Burn");
    expect(await screen.findByText("The deck has all of these cards already.")).toBeOnTheScreen();
    expect(screen.getByRole("button", { name: "Import the deck" })).toBeDisabled();
  });

  it("takes the copies ticked as owned and adds the ones ticked as just bought", async () => {
    const user = userEvent.setup();
    await show(owned);
    await open(user, LIST);
    await nameIt(user);
    await press(user, "Some of them are in my vault");
    // The Sol Ring is in a deck: it is never taken from there.
    expect(screen.getByRole("checkbox", { name: "I own 1 Lightning Bolt" })).toBeChecked();
    expect(screen.queryByRole("checkbox", { name: /I own .* Sol Ring/ })).toBeNull();
    expect(screen.getByText(/Becomes a list deck\. 1 card you own moves/)).toBeOnTheScreen();
    await user.press(screen.getByRole("checkbox", { name: "I just bought 2 Lightning Bolt" }));
    await press(user, "Import the deck");
    await press(user, "Show the decklist");
    expect(await screen.findByText("Vintage · 4/60 · 1 missing")).toBeOnTheScreen();
    await go(user, "Add cards");
    expect(await screen.findByRole("button", { name: "Unfiled: 0 cards" })).toBeOnTheScreen();
  });

  it("puts the commander in its slot, and leaves lines it cannot match for the user", async () => {
    const user = userEvent.setup();
    await show();
    await open(user, "Commander\n1 Krenko, Mob Boss\n\nDeck\n1 Lightning Blot\n1 Zzz\n");
    expect(await screen.findByText("2 lines need a look")).toBeOnTheScreen();
    await press(user, "Line 5 is Lightning Bolt (LEA #161)");
    expect(await screen.findByText("Deck list: 2 cards found.")).toBeOnTheScreen();
    expect(screen.getByRole("button", { name: "Import as Commander" })).toBeSelected();
    await user.type(screen.getByLabelText("Name of the imported deck"), "Goblins");
    await press(user, "No, they are new cards");
    await press(user, "Import the deck");
    await press(user, "Show the decklist");
    expect(await screen.findByText("Commander · 1/99")).toBeOnTheScreen();
    expect(
      screen.getByRole("button", { name: "Open Krenko, Mob Boss, commander of Goblins" }),
    ).toBeOnTheScreen();
  });
});

describe("importing a collection (tracer I2)", () => {
  const CSV =
    "Count,Name,Edition,Condition,Language,Foil,Collector Number,Proxy\n" +
    "3,Lightning Bolt,lea,Near Mint,English,,161,False\n" +
    "1,Sol Ring,cmm,Near Mint,English,foil,410,False\n" +
    "1,Sol Ring,cmm,Near Mint,English,,410,True\n";

  it("adds to Unfiled only what the vault lacks, or everything when asked", async () => {
    const user = userEvent.setup();
    await show(async (vault) => {
      await vault.addCopy({ printingId: leaBolt!.id, attributes: nm });
    });
    await open(user, CSV);
    expect(await screen.findByText("Moxfield CSV: 4 cards found.")).toBeOnTheScreen();
    expect(screen.getByText("A proxy isn't a card you own.")).toBeOnTheScreen();
    await press(user, "Add 3 cards to Unfiled");
    expect(await screen.findByText("Added 3 cards to Unfiled.")).toBeOnTheScreen();
    await go(user, "Add cards");
    expect(await screen.findByRole("button", { name: "Unfiled: 4 cards" })).toBeOnTheScreen();

    await open(user, CSV);
    expect(await screen.findByRole("button", { name: "Add 0 cards to Unfiled" })).toBeDisabled();
    await user.press(screen.getByRole("checkbox", { name: "Add every card as a new copy" }));
    await press(user, "Add 4 cards to Unfiled");
    await go(user, "Add cards");
    expect(await screen.findByRole("button", { name: "Unfiled: 8 cards" })).toBeOnTheScreen();
  });

  it("reads a pasted list as loose cards when the user says so", async () => {
    const user = userEvent.setup();
    await show();
    await user.type(screen.getByLabelText("Paste a list or a link"), "2 Sol Ring");
    await press(user, "Read the list");
    await press(user, "Loose cards");
    await press(user, "Add 2 cards to Unfiled");
    await go(user, "Add cards");
    expect(await screen.findByRole("button", { name: "Unfiled: 2 cards" })).toBeOnTheScreen();
  });
});

describe("importing a deck from its link (tracer I3)", () => {
  const LINK = "https://scryfall.com/@someone/decks/9a446e57-cf41-43dc-a8df-b73be700926d";
  const realFetch = globalThis.fetch;
  const fetched = jest.fn<typeof fetch>();
  beforeEach(() => {
    fetched.mockReset();
    globalThis.fetch = fetched as typeof fetch;
  });
  afterEach(() => {
    globalThis.fetch = realFetch;
  });
  const answer = (status: number, body: string) =>
    fetched.mockResolvedValueOnce({
      ok: status === 200,
      status,
      text: () => Promise.resolve(body),
    } as Response);
  const paste = async (user: ReturnType<typeof userEvent.setup>, text: string) => {
    await user.clear(screen.getByLabelText("Paste a list or a link"));
    await user.type(screen.getByLabelText("Paste a list or a link"), text);
    await press(user, "Read the list");
  };

  it("loads a Scryfall deck with its name, for the usual review", async () => {
    const user = userEvent.setup();
    await show();
    const card = { id: sol!.id, name: "Sol Ring", set: "cmm", collector_number: "410" };
    const line = { count: 2, raw_text: "2 Sol Ring", printing_specified: true, finish: "foil" };
    answer(
      200,
      JSON.stringify({
        object: "deck",
        name: "Rings",
        entries: { mainboard: [{ ...line, card_digest: card }] },
      }),
    );
    await paste(user, LINK);
    expect(await screen.findByText("Scryfall deck: 2 cards found.")).toBeOnTheScreen();
    expect(fetched.mock.calls.map(([address]) => address)).toEqual([
      "https://api.scryfall.com/decks/9a446e57-cf41-43dc-a8df-b73be700926d/export/json",
    ]);
    expect(screen.getByLabelText("Name of the imported deck")).toHaveDisplayValue("Rings");
    await press(user, "Import as Vintage");
    await press(user, "No, they are new cards");
    await press(user, "Import the deck");
    await press(user, "Show the decklist");
    expect(await screen.findByText("Vintage · 2/60")).toBeOnTheScreen();
  });

  it("loads a ManaBox deck through the server (tracer I4)", async () => {
    const user = userEvent.setup();
    const deps = testDeps();
    const loadDeck = jest.fn<LoadDeck>().mockResolvedValue({
      name: "Party Time",
      cards: [
        {
          name: "Sol Ring",
          quantity: 2,
          scryfallId: sol!.id,
          setId: "cmm",
          collectorNumber: "410",
          boardCategory: 0,
          variant: 1,
          proxy: false,
        },
      ],
    });
    await renderApp({
      at: "/import",
      deps,
      services: Promise.resolve(testServices(deps, { loadDeck })),
    });
    await screen.findByRole("button", { name: "Choose a file" });
    await paste(user, "https://manabox.app/decks/OqUd1vrIRD--RJGH4ZfedQ");
    expect(await screen.findByText("ManaBox deck: 2 cards found.")).toBeOnTheScreen();
    expect(screen.getByLabelText("Name of the imported deck")).toHaveDisplayValue("Party Time");
    expect(loadDeck.mock.calls).toEqual([
      [{ from: "server", site: "manabox", id: "OqUd1vrIRD--RJGH4ZfedQ" }],
    ]);
  });

  it("says why a link can't be loaded, and asks no site that doesn't allow it", async () => {
    const user = userEvent.setup();
    const warn = jest.spyOn(console, "warn").mockImplementation(() => undefined);
    await show();
    await paste(user, "https://moxfield.com/decks/1");
    expect(await screen.findByText(/from Moxfield links yet/)).toBeOnTheScreen();
    await paste(user, "https://example.com/decks/1");
    expect(await screen.findByText(/isn't a link to a deck/)).toBeOnTheScreen();
    expect(fetched).not.toHaveBeenCalled();

    answer(404, "{}");
    await paste(user, LINK);
    expect(
      await screen.findByText(new VaultError("DECK_LINK_NOT_FOUND").message),
    ).toBeOnTheScreen();
    answer(200, "<html>");
    await paste(user, LINK);
    expect(
      await screen.findByText(new VaultError("DECK_LINK_UNREADABLE").message),
    ).toBeOnTheScreen();
    answer(503, "");
    await paste(user, LINK);
    expect(
      await screen.findByText(new VaultError("DECK_SITE_NOT_ANSWERING").message),
    ).toBeOnTheScreen();
    fetched.mockRejectedValueOnce(new TypeError("Network request failed"));
    await paste(user, LINK);
    expect(
      await screen.findByText(new VaultError("DECK_SITE_NOT_ANSWERING").message),
    ).toBeOnTheScreen();
    expect(warn).toHaveBeenCalledTimes(1);
    warn.mockRestore();
  });
});
