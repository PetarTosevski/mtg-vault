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
import { render, screen, userEvent } from "@testing-library/react-native";
import { Text } from "react-native";
import { SafeAreaProvider } from "react-native-safe-area-context";
import { AccountContext } from "../../account-context.tsx";
import { VaultProvider } from "../../vault-context.tsx";
import { VaultScreen } from "../VaultScreen.tsx";

const mockSaveTextFile = jest.fn<(name: string, mediaType: string, text: string) => void>();

// The web build's download; phones cannot save files yet (save-file.ts).
jest.mock("../../save-file", () => ({
  canSaveFiles: true,
  saveTextFile: (name: string, mediaType: string, text: string) =>
    mockSaveTextFile(name, mediaType, text),
}));

const [sol, leaBolt, counterspell, , krenko, chandra, lurrus] = fixturePrintings;
const nm = { finish: "nonfoil", condition: "NM", language: "en" } as const;

/** The vault screen over a collection `seed` fills through the real domain first. */
async function show(seed: (vault: Vault) => Promise<void>) {
  mockSaveTextFile.mockClear();
  const deps: VaultDeps = {
    store: new InMemoryEventStore(),
    catalog: new FixtureCatalog(fixturePrintings),
    clock: new ManualClock(),
    ids: new SequentialIds(),
  };
  await seed(await Vault.open({ ...deps, ids: new SequentialIds(500) }));
  await render(
    <SafeAreaProvider
      initialMetrics={{
        frame: { x: 0, y: 0, width: 390, height: 844 },
        insets: { top: 0, left: 0, right: 0, bottom: 0 },
      }}
    >
      <AccountContext
        value={{ pendingChanges: () => Promise.resolve(0), signOut: () => Promise.resolve() }}
      >
        <VaultProvider
          services={Promise.resolve({
            deps,
            onExternalChange: () => () => undefined,
            onRefused: () => () => undefined,
            catalogStatus: {
              current: () => ({ state: "ready", version: "fixture" }) as const,
              onChange: () => () => undefined,
            },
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
}

/** A commander deck "Krenko": Krenko leads two Sol Rings, a Lightning Bolt and a Counterspell. */
async function krenkoDeck(vault: Vault) {
  const deckId = await vault.createDeck("Krenko", "commander");
  const main = { kind: "deck", deckId, part: "main" } as const;
  await vault.addCopy({
    printingId: krenko!.id,
    attributes: nm,
    to: { ...main, part: "commander" },
  });
  for (const printing of [sol!, sol!, leaBolt!, counterspell!])
    await vault.addCopy({ printingId: printing.id, attributes: nm, to: main });
}

const savedFile = () => {
  const [name, mediaType, text] = mockSaveTextFile.mock.calls.at(-1)!;
  return { name, mediaType, text };
};

describe("deck views (tracer 8g)", () => {
  it("shows a deck as stacks by type, by mana value or as a list, and remembers the choice", async () => {
    const user = userEvent.setup();
    await show(krenkoDeck);
    await user.press(await screen.findByRole("button", { name: "Open deck Krenko" }));

    expect(await screen.findByRole("heading", { name: "Instants 2" })).toBeOnTheScreen();
    expect(screen.getByRole("heading", { name: "Artifacts 2" })).toBeOnTheScreen();
    expect(screen.getByRole("button", { name: "Stacks by type" })).toBeSelected();
    // The commander stays the deck's face, in no stack.
    expect(screen.queryByRole("heading", { name: /^Creatures/ })).toBeNull();
    // Spells by type in the deckbuilders' order: instants before artifacts.
    const stacks = screen.getAllByRole("heading", { name: /^(Instants|Artifacts) / });
    expect(stacks).toHaveLength(2);
    expect(stacks[0]).toHaveTextContent("Instants 2");
    expect(stacks[1]).toHaveTextContent("Artifacts 2");

    await user.press(screen.getByRole("button", { name: "By mana value" }));
    expect(await screen.findByRole("heading", { name: "Mana value 1 3" })).toBeOnTheScreen();
    expect(screen.getByRole("heading", { name: "Mana value 2 1" })).toBeOnTheScreen();
    expect(screen.getByRole("button", { name: "By mana value" })).toBeSelected();

    await user.press(screen.getByRole("button", { name: "List" }));
    expect(await screen.findByText("Sol Ring ×2")).toBeOnTheScreen();
    expect(screen.queryByRole("heading", { name: /^Mana value/ })).toBeNull();
    expect(screen.getByRole("button", { name: "Open Counterspell in Krenko" })).toBeOnTheScreen();

    await user.press(screen.getByRole("button", { name: "Close deck Krenko" }));
    await user.press(await screen.findByRole("button", { name: "Open deck Krenko" }));
    expect(await screen.findByRole("button", { name: "List" })).toBeSelected();
  });

  it("keeps a list deck's missing cards, and bringing one in, in every view", async () => {
    const user = userEvent.setup();
    await show(async (vault) => {
      await vault.addCopy({ printingId: sol!.id, attributes: nm });
      const deckId = await vault.createDeck("Goblins", "casual", "list");
      await vault.listCard(deckId, sol!.id);
      await vault.listCard(deckId, leaBolt!.id);
    });
    await user.press(await screen.findByRole("button", { name: "Open deck Goblins" }));
    await user.press(await screen.findByRole("button", { name: "By mana value" }));

    expect(await screen.findByRole("heading", { name: "Mana value 1 2" })).toBeOnTheScreen();
    expect(screen.getAllByText("○ Missing")).toHaveLength(2);
    await user.press(
      screen.getByRole("button", { name: "Bring Sol Ring from Unfiled into Goblins" }),
    );
    expect(await screen.findByText("Casual · 2 cards · 1 missing")).toBeOnTheScreen();
    expect(screen.getByRole("heading", { name: "Mana value 1 2" })).toBeOnTheScreen();
    expect(screen.getByRole("button", { name: "Open Sol Ring in Goblins" })).toBeOnTheScreen();
  });
});

describe("the pull list (tracer 8d)", () => {
  /** "Goblins" lists a Sol Ring, two Bolts and a Krenko; the user owns copies in Unfiled, a binder and a deck. */
  async function goblins(vault: Vault) {
    const binderId = await vault.createBinder("Rares");
    const azula = await vault.createDeck("Azula", "modern");
    const pocket = { kind: "binder", binderId, page: 3, row: 1, column: 2 } as const;
    await vault.addCopy({ printingId: sol!.id, attributes: nm });
    await vault.addCopy({
      printingId: sol!.id,
      attributes: { ...nm, finish: "foil" },
      to: pocket,
    });
    await vault.addCopy({ printingId: leaBolt!.id, attributes: nm });
    await vault.addCopy({
      printingId: krenko!.id,
      attributes: nm,
      to: { kind: "deck", deckId: azula, part: "main" },
    });
    const deckId = await vault.createDeck("Goblins", "casual", "list");
    for (const printing of [sol!, leaBolt!, leaBolt!, krenko!])
      await vault.listCard(deckId, printing.id);
  }
  const foilSol = "Use the copy in Rares, page 3, row 1, column 2, CMM #410 · Foil · NM · English";

  it("moves only the ticked copies into the deck, never one from another deck by itself", async () => {
    const user = userEvent.setup();
    await show(goblins);
    await user.press(await screen.findByRole("button", { name: "Open deck Goblins" }));
    await user.press(await screen.findByRole("button", { name: "Build this deck · 2 to fetch" }));

    expect(
      screen.getByText("2 missing cards have no copy to fetch outside your decks."),
    ).toBeOnTheScreen();
    expect(screen.getAllByRole("checkbox")).toHaveLength(2);
    expect(screen.getByRole("button", { name: "Move 0 ticked into the deck" })).toBeDisabled();
    await user.press(screen.getByRole("checkbox", { name: "Fetched Sol Ring from Unfiled" }));
    expect(screen.getByRole("checkbox", { name: "Fetched Sol Ring from Unfiled" })).toBeChecked();
    await user.press(screen.getByRole("button", { name: "Move 1 ticked into the deck" }));
    expect(await screen.findByText("Casual · 4 cards · 3 missing")).toBeOnTheScreen();

    await user.press(screen.getByRole("button", { name: "Tick all" }));
    await user.press(screen.getByRole("button", { name: "Move 1 ticked into the deck" }));
    expect(await screen.findByText("Casual · 4 cards · 2 missing")).toBeOnTheScreen();
    expect(screen.getByText("Nothing left to fetch.")).toBeOnTheScreen();
    expect(
      screen.getByRole("button", { name: "Bring Krenko, Mob Boss from deck Azula into Goblins" }),
    ).toBeOnTheScreen();
  });

  it("changes the copy to fetch on the card itself, on the pull list too, and drops its tick", async () => {
    const user = userEvent.setup();
    await show(goblins);
    await user.press(await screen.findByRole("button", { name: "Open deck Goblins" }));
    await user.press(await screen.findByRole("button", { name: "Build this deck · 2 to fetch" }));
    await user.press(screen.getByRole("button", { name: "Tick all" }));

    await user.press(
      screen.getByRole("button", {
        name: "Change the copy of Sol Ring from Unfiled for Goblins",
      }),
    );
    await user.press(
      screen.getByRole("button", { name: `${foilSol}, for Sol Ring from Unfiled for Goblins` }),
    );
    expect(
      await screen.findByRole("checkbox", {
        name: "Fetched Sol Ring from Rares, page 3, row 1, column 2",
      }),
    ).not.toBeChecked();
    expect(screen.queryByRole("checkbox", { name: "Fetched Sol Ring from Unfiled" })).toBeNull();
    expect(screen.getByRole("button", { name: "Move 1 ticked into the deck" })).toBeOnTheScreen();
  });

  it("changes a copy already in the deck: the old one goes to Unfiled", async () => {
    const user = userEvent.setup();
    await show(goblins);
    await user.press(await screen.findByRole("button", { name: "Open deck Goblins" }));
    await user.press(
      await screen.findByRole("button", { name: "Bring Sol Ring from Unfiled into Goblins" }),
    );
    await user.press(
      await screen.findByRole("button", { name: "Change the copy of Sol Ring in Goblins" }),
    );
    await user.press(screen.getByRole("button", { name: `${foilSol}, for Sol Ring in Goblins` }));
    await user.press(
      await screen.findByRole("button", { name: "Change the copy of Sol Ring in Goblins" }),
    );
    expect(
      screen.getByRole("button", {
        name: "Use the copy in Unfiled, CMM #410 · Non-foil · NM · English, for Sol Ring in Goblins",
      }),
    ).toBeOnTheScreen();
    expect(screen.getByText("Casual · 4 cards · 3 missing")).toBeOnTheScreen();
  });
});

describe("taking a deck apart, and deleting it (tracer 8e)", () => {
  /** Built "Goblins": a Sol Ring from a pocket filled since, a Bolt from Azula, a Counterspell from a free pocket. */
  async function goblins(vault: Vault) {
    const binderId = await vault.createBinder("Rares");
    const pocket = (column: number) =>
      ({ kind: "binder", binderId, page: 1, row: 1, column }) as const;
    const azula = await vault.createDeck("Azula", "modern");
    const deckId = await vault.createDeck("Goblins", "casual");
    const main = { kind: "deck", deckId, part: "main" } as const;
    for (const [printing, from] of [
      [sol!, pocket(1)],
      [leaBolt!, { ...main, deckId: azula }],
      [counterspell!, pocket(2)],
    ] as const) {
      const copy = await vault.addCopy({ printingId: printing.id, attributes: nm, to: from });
      await vault.moveCopy(copy, main);
    }
    await vault.addCopy({ printingId: krenko!.id, attributes: nm, to: pocket(1) });
  }

  it("asks about cards that can't simply go back, and leaves a list deck behind", async () => {
    const user = userEvent.setup();
    await show(goblins);
    await user.press(await screen.findByRole("button", { name: "Open deck Goblins" }));
    await user.press(await screen.findByRole("button", { name: "Take Goblins apart" }));

    expect(screen.getByText("To Rares, page 1, row 1, column 2")).toBeOnTheScreen();
    expect(screen.getByText("Their old pocket has another card now · 1")).toBeOnTheScreen();
    expect(screen.getByRole("button", { name: "Sol Ring to Unfiled" })).toBeSelected();
    await user.press(
      screen.getByRole("button", { name: "Sol Ring to Rares, page 1, row 1, column 3" }),
    );
    expect(screen.getByText("From Azula")).toBeOnTheScreen();
    await user.press(screen.getByRole("button", { name: "Lightning Bolt to Azula, sideboard" }));
    await user.press(screen.getByRole("button", { name: "Take it apart" }));

    expect(await screen.findByText("Casual · 3 cards · 3 missing")).toBeOnTheScreen();
    expect(screen.getByText("In Rares, page 1, row 1, column 3")).toBeOnTheScreen();
    expect(screen.getByText("In deck Azula, sideboard")).toBeOnTheScreen();

    // Azula has it beside the deck, not in it, until the user moves it in.
    await user.press(screen.getByRole("button", { name: "Open deck Azula" }));
    expect(await screen.findByText("Modern · 0/60")).toBeOnTheScreen();
    expect(screen.getByRole("heading", { name: "Sideboard 1/15" })).toBeOnTheScreen();
    await user.press(screen.getByRole("button", { name: "Open Lightning Bolt beside Azula" }));
    await user.press(
      await screen.findByRole("button", { name: "Move to the deck's cards: Lightning Bolt" }),
    );
    expect(await screen.findByText("Modern · 1/60")).toBeOnTheScreen();
  });

  it("deletes a deck after a warning, all its cards to Unfiled with one switch", async () => {
    const user = userEvent.setup();
    await show(goblins);
    await user.press(await screen.findByRole("button", { name: "Open deck Goblins" }));
    await user.press(await screen.findByRole("button", { name: "Delete deck Goblins" }));
    expect(screen.getByRole("alert")).toHaveTextContent(/can't be brought back.*Its 3 cards stay/);
    await user.press(screen.getByRole("button", { name: "To Unfiled" }));
    expect(screen.queryByText("From Azula")).toBeNull();
    await user.press(screen.getByRole("button", { name: "Delete the deck" }));
    expect(await screen.findByRole("button", { name: "Unfiled: 3 cards" })).toBeOnTheScreen();
    expect(screen.queryByRole("button", { name: "Open deck Goblins" })).toBeNull();
  });

  it("deletes an empty deck at once, but warns that a list is lost", async () => {
    const user = userEvent.setup();
    await show(async (vault) => {
      await vault.createDeck("Empty", "modern");
      const burn = await vault.createDeck("Burn", "modern", "list");
      await vault.listCard(burn, leaBolt!.id);
    });
    await user.press(await screen.findByRole("button", { name: "Open deck Empty" }));
    await user.press(await screen.findByRole("button", { name: "Delete deck Empty" }));
    await user.press(await screen.findByRole("button", { name: "Open deck Burn" }));
    expect(screen.queryByRole("button", { name: "Open deck Empty" })).toBeNull();
    await user.press(await screen.findByRole("button", { name: "Delete deck Burn" }));
    expect(screen.getByRole("alert")).toHaveTextContent(/Its list of 1 card is lost/);
    await user.press(screen.getByRole("button", { name: "Keep the deck" }));
    expect(screen.getByRole("button", { name: "Delete deck Burn" })).toBeOnTheScreen();
  });
});

describe("the other formats' checks (tracer 8f)", () => {
  it("counts copies over a built deck and its sideboard, and warns by the deck's own format", async () => {
    const user = userEvent.setup();
    await show(async (vault) => {
      const deckId = await vault.createDeck("Burn", "vintage");
      await vault.addCopy({
        printingId: sol!.id,
        attributes: nm,
        to: { kind: "deck", deckId, part: "main" },
      });
      await vault.addCopy({ printingId: sol!.id, attributes: nm });
    });
    await user.press(await screen.findByRole("button", { name: "Open deck Burn" }));
    await user.type(await screen.findByLabelText("Search cards you own"), "Sol");
    await user.press(screen.getByRole("button", { name: "Add to the sideboard" }));
    expect(screen.queryByText(/● Illegal/)).toBeNull();
    await user.press(
      screen.getByRole("button", { name: "Add Sol Ring from Unfiled to the sideboard of Burn" }),
    );
    expect(await screen.findByRole("heading", { name: "Sideboard 1/15" })).toBeOnTheScreen();
    // Restricted in Vintage: one copy, wherever the two are.
    expect(
      await screen.findAllByText("● Illegal: more copies than the format allows"),
    ).toHaveLength(2);
    expect(screen.getByText("Vintage · 1/60")).toBeOnTheScreen();
  });

  it("lists Maybe cards from the whole card list, outside the count and the checks", async () => {
    const user = userEvent.setup();
    await show(async (vault) => {
      const deckId = await vault.createDeck("Goblins", "commander", "list");
      await vault.listCard(deckId, sol!.id);
      await vault.listCard(deckId, sol!.id, "side");
      const burn = await vault.createDeck("Old", "legacy", "list");
      await vault.listCard(burn, sol!.id);
    });
    await user.press(await screen.findByRole("button", { name: "Open deck Goblins" }));
    expect(await screen.findByRole("heading", { name: "Maybe 1" })).toBeOnTheScreen();
    expect(screen.getByText("Commander · 1/99 · 1 missing")).toBeOnTheScreen();
    expect(screen.queryByText(/● Illegal/)).toBeNull();
    await user.type(
      screen.getByLabelText("Search all cards for the maybe section of Goblins"),
      "Counterspell",
    );
    await user.press(
      await screen.findByRole("button", {
        name: "Add Counterspell (MH2) to the maybe section of Goblins",
      }),
    );
    expect(await screen.findByRole("heading", { name: "Maybe 2" })).toBeOnTheScreen();

    await user.press(screen.getByRole("button", { name: "Open deck Old" }));
    expect(await screen.findByText("▲ Warning: banned in Legacy")).toBeOnTheScreen();
  });
});

describe("faces, companions, slots and formats (tracer 8h)", () => {
  it("shows the face picked from a list deck's cards, owned or not, and a companion beside it", async () => {
    const user = userEvent.setup();
    await show(async (vault) => {
      const deckId = await vault.createDeck("Burn", "vintage", "list");
      await vault.listCard(deckId, leaBolt!.id);
      await vault.listCard(deckId, sol!.id);
      await vault.listCard(deckId, lurrus!.id, "side");
    });
    await user.press(await screen.findByRole("button", { name: "Open deck Burn" }));
    expect(await screen.findByText("Companion: Lurrus of the Dream-Den")).toBeOnTheScreen();
    await user.press(await screen.findByRole("button", { name: "Choose the face of Burn" }));
    await user.press(screen.getByRole("button", { name: "Use Sol Ring as the face of Burn" }));
    await user.press(await screen.findByRole("button", { name: "Change the face of Burn" }));
    expect(
      screen.getByRole("button", { name: "Use Lightning Bolt as the face of Burn" }),
    ).toBeOnTheScreen();
    await user.press(screen.getByRole("button", { name: "Show no face for Burn" }));
    expect(
      await screen.findByRole("button", { name: "Choose the face of Burn" }),
    ).toBeOnTheScreen();
  });

  it("gives Oathbreaker its two slots, and moves them among the cards in a format without", async () => {
    const user = userEvent.setup();
    await show(async (vault) => {
      const deckId = await vault.createDeck("Fire", "oathbreaker");
      for (const printing of [chandra!, leaBolt!])
        await vault.addCopy({
          printingId: printing.id,
          attributes: nm,
          to: { kind: "deck", deckId, part: "main" },
        });
    });
    await user.press(await screen.findByRole("button", { name: "Open deck Fire" }));
    expect(await screen.findByText("Oathbreaker · 2/58")).toBeOnTheScreen();
    await user.press(
      await screen.findByRole("button", { name: "Open Chandra, Torch of Defiance in Fire" }),
    );
    await user.press(
      await screen.findByRole("button", {
        name: "Make Chandra, Torch of Defiance the Oathbreaker",
      }),
    );
    await user.press(await screen.findByRole("button", { name: "Open Lightning Bolt in Fire" }));
    await user.press(
      await screen.findByRole("button", { name: "Make Lightning Bolt the signature spell" }),
    );
    expect(await screen.findByText("Oathbreaker · 0/58")).toBeOnTheScreen();
    expect(
      screen.getByRole("button", { name: "Open Lightning Bolt, signature spell of Fire" }),
    ).toBeOnTheScreen();
    expect(screen.queryByText(/▲ Warning|● Illegal/)).toBeNull();

    await user.press(screen.getByRole("button", { name: "Change the format of Fire" }));
    await user.press(screen.getByRole("button", { name: "Change Fire to Pauper" }));
    expect(await screen.findByText("Pauper · 2/60")).toBeOnTheScreen();
    expect(screen.getByText("▲ Warning: not legal in Pauper")).toBeOnTheScreen();
  });
});

describe("deck export (tracer 8g)", () => {
  it("downloads a deck as text, for Moxfield and Archidekt, or for Arena", async () => {
    const user = userEvent.setup();
    await show(krenkoDeck);
    await user.press(await screen.findByRole("button", { name: "Open deck Krenko" }));

    await user.press(await screen.findByRole("button", { name: "Download Krenko as Text" }));
    expect(savedFile().name).toMatch(/^mtg-vault-krenko-text-\d{4}-\d{2}-\d{2}\.txt$/);
    expect(savedFile().mediaType).toBe("text/plain");
    expect(savedFile().text).toBe(
      "// Commander\n1 Krenko, Mob Boss\n\n// Deck\n1 Counterspell\n1 Lightning Bolt\n2 Sol Ring\n",
    );

    await user.press(screen.getByRole("button", { name: "Download Krenko as Moxfield/Archidekt" }));
    expect(savedFile().name).toMatch(/^mtg-vault-krenko-moxfield-archidekt-/);
    expect(savedFile().text).toBe(
      [
        "1x Krenko, Mob Boss (fdn) 204 [Commander{top}]",
        "1x Counterspell (mh2) 267",
        "1x Lightning Bolt (lea) 161",
        "2x Sol Ring (cmm) 410",
        "",
      ].join("\n"),
    );

    await user.press(screen.getByRole("button", { name: "Download Krenko as Arena" }));
    expect(savedFile().text).toBe(
      "Commander\n1 Krenko, Mob Boss\n\nDeck\n1 Counterspell\n1 Lightning Bolt\n2 Sol Ring\n",
    );
  });

  it("lists a list deck's missing cards without a printing", async () => {
    const user = userEvent.setup();
    await show(async (vault) => {
      const deckId = await vault.createDeck("Burn", "modern", "list");
      await vault.addCopy({
        printingId: leaBolt!.id,
        attributes: nm,
        to: { kind: "deck", deckId, part: "main" },
      });
      for (let n = 0; n < 3; n++) await vault.listCard(deckId, leaBolt!.id);
    });
    await user.press(await screen.findByRole("button", { name: "Open deck Burn" }));

    await user.press(
      await screen.findByRole("button", { name: "Download Burn as Moxfield/Archidekt" }),
    );
    expect(savedFile().text).toBe("2x Lightning Bolt\n1x Lightning Bolt (lea) 161\n");
    await user.press(screen.getByRole("button", { name: "Download Burn as Arena" }));
    expect(savedFile().text).toBe("Deck\n3 Lightning Bolt\n");
  });

  it("offers no export for an empty deck", async () => {
    const user = userEvent.setup();
    await show(async (vault) => {
      await vault.createDeck("Empty", "modern");
    });
    await user.press(await screen.findByRole("button", { name: "Open deck Empty" }));
    expect(await screen.findByText("No cards in this deck yet.")).toBeOnTheScreen();
    expect(screen.queryByRole("button", { name: "Download Empty as Text" })).toBeNull();
    expect(screen.queryByRole("button", { name: "Stacks by type" })).toBeNull();
  });
});
