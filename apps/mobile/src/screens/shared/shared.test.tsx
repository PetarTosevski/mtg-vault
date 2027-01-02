import { describe, expect, it, jest } from "@jest/globals";
import { Vault, VaultError, publicBinder, publicDeck } from "@mtg/core";
import { fixturePrintings } from "@mtg/core/fakes";
import type { PublicDeck } from "@mtg/protocol";
import { screen, userEvent, within } from "@testing-library/react-native";
import { publicBinderLink, publicDeckLink } from "../../site.ts";
import { renderApp, testDeps, testServices } from "../../testing/render-app.tsx";
import { sharedLink } from "./GuestShared.tsx";
import { pictureName } from "./SharedDeck.tsx";

const mockSavePicture = jest.fn<(view: unknown, name: string) => Promise<void>>();
jest.mock("../../save-picture", () => ({
  SAVE_PICTURE: "Save as a picture",
  savePicture: (view: unknown, name: string) => mockSavePicture(view, name),
}));

const card = (name: string) => {
  const printing = fixturePrintings.find((p) => p.name === name);
  if (!printing) throw new Error(`no fixture ${name}`);
  return printing;
};
const nm = { finish: "nonfoil", condition: "NM", language: "en" } as const;

/** Krenko leads Sol Rings, a foil Counterspell and a Bolt in the sideboard. */
async function goblins(vault: Vault) {
  const deckId = await vault.createDeck("Goblins", "commander");
  const main = { kind: "deck", deckId, part: "main" } as const;
  await vault.addCopy({
    printingId: card("Krenko, Mob Boss").id,
    attributes: nm,
    to: { ...main, part: "commander" },
  });
  for (let n = 0; n < 3; n++)
    await vault.addCopy({ printingId: card("Sol Ring").id, attributes: nm, to: main });
  await vault.addCopy({
    printingId: card("Counterspell").id,
    attributes: { ...nm, finish: "foil" },
    to: main,
  });
  await vault.addCopy({
    printingId: card("Lightning Bolt").id,
    attributes: nm,
    to: { ...main, part: "side" },
  });
  await vault.describeDeck(deckId, "Many goblins, then more.", ["Tokens", "Aggro"]);
  return deckId;
}

const noShared = testServices(testDeps()).loadShared;

describe("public decks and their spotlight (decision mtg-i1y.119)", () => {
  it("knows a public link from any other address", () => {
    expect(sharedLink("/d/abc-123")).toEqual({ kind: "deck", id: "abc-123" });
    expect(sharedLink("/b/abc-123/")).toEqual({ kind: "binder", id: "abc-123" });
    expect(sharedLink("/deck/abc-123")).toBeNull();
    expect(sharedLink("/binder/abc-123")).toBeNull();
    expect(sharedLink("/d/")).toBeNull();
    expect(publicDeckLink("abc")).toBe("https://vault.dualityheart.com/d/abc");
    expect(publicBinderLink("abc")).toBe("https://vault.dualityheart.com/b/abc");
  });

  it("is private until its owner makes it public in two steps, then shows its link", async () => {
    const { store } = await renderApp({
      at: "/",
      seed: async (vault) => void (await goblins(vault)),
    });
    const user = userEvent.setup();
    await user.press(await screen.findByRole("link", { name: /Goblins/ }));
    expect(await screen.findByText("Private: only you see this deck.")).toBeOnTheScreen();
    await user.press(
      screen.getByRole("button", { name: "Make Goblins public, after a look at what that shows" }),
    );
    expect(screen.getByText(/^Anyone with the link sees its name/)).toBeOnTheScreen();
    expect((await store.readAll()).some((event) => event.type === "deck.shared")).toBe(false);
    await user.press(screen.getByRole("button", { name: "Make Goblins public" }));
    const link = await screen.findByLabelText("Link to the public deck");
    expect(link).toHaveTextContent(/^https:\/\/vault\.dualityheart\.com\/d\/.+/);
    expect((await store.readAll()).at(-1)).toMatchObject({ type: "deck.shared", public: true });
    await user.press(screen.getByRole("button", { name: "Make Goblins private" }));
    expect(await screen.findByText("Private: only you see this deck.")).toBeOnTheScreen();
    expect((await store.readAll()).at(-1)).toMatchObject({ type: "deck.shared", public: false });
  });

  it("puts the owner's deck on a poster: its leader, words, figures, highlights and price", async () => {
    await renderApp({ at: "/", seed: async (vault) => void (await goblins(vault)) });
    const user = userEvent.setup();
    await user.press(await screen.findByRole("link", { name: /Goblins/ }));
    await user.press(
      await screen.findByRole("button", { name: "Spotlight on Goblins: the deck as a poster" }),
    );
    const poster = await screen.findByLabelText("Spotlight on Goblins");
    expect(
      await within(poster).findByRole("heading", { name: "Krenko, Mob Boss" }),
    ).toBeOnTheScreen();
    expect(within(poster).getByText("COMMANDER SPOTLIGHT")).toBeOnTheScreen();
    expect(within(poster).getByText("Goblins · Commander")).toBeOnTheScreen();
    expect(within(poster).getByText("Many goblins, then more.")).toBeOnTheScreen();
    expect(within(poster).getByLabelText("Roles")).toHaveTextContent("TokensAggro");
    expect(within(poster).getByLabelText("Colours")).toBeOnTheScreen();
    expect(within(poster).getByText(/^Bracket \d$/)).toBeOnTheScreen();
    // The owner's username, and no QR code while the deck is private.
    expect(within(poster).getByText("by @tester")).toBeOnTheScreen();
    expect(within(poster).queryByLabelText(/^QR code/)).toBeNull();
    expect(within(poster).getByLabelText("Cards by type")).toHaveTextContent(
      "1Creatures1Instants3Artifacts",
    );
    expect(within(poster).getByLabelText("What the cards do")).toHaveTextContent(
      "0Game Changers3Ramp0Card draw1Interaction",
    );
    // The dearest by the market shown, the sideboard's Bolt and the leader left out.
    expect(within(poster).getByLabelText("Card highlights")).toHaveTextContent(
      /^(CounterspellSol Ring|Sol RingCounterspell)$/,
    );
    expect(
      within(poster).getByText(/ on (Cardmarket|TCGplayer) · \d without a price$/),
    ).toBeOnTheScreen();
    // Every card below it, with what is kept beside the deck.
    expect(screen.getByLabelText("Commander")).toHaveTextContent(/1 Krenko, Mob Boss · FDN #204/);
    expect(screen.getByLabelText("Artifacts")).toHaveTextContent(/3 Sol Ring · CMM #410/);
    expect(screen.getByLabelText("Instants")).toHaveTextContent(/1 Counterspell · MH2 #267 · foil/);
    expect(screen.getByLabelText("Maybe")).toHaveTextContent(/1 Lightning Bolt/);
  });

  it("shows the cards its owner picks instead of the dearest, four at most, and the bracket aimed for", async () => {
    const { store } = await renderApp({
      at: "/",
      seed: async (vault) => {
        const deckId = await goblins(vault);
        await vault.targetBracket(deckId, 3);
      },
    });
    const user = userEvent.setup();
    await user.press(await screen.findByRole("link", { name: /Goblins/ }));
    await user.press(
      await screen.findByRole("button", { name: "Spotlight on Goblins: the deck as a poster" }),
    );
    const poster = await screen.findByLabelText("Spotlight on Goblins");
    expect(await within(poster).findByText(/^Bracket \d · aims for 3$/)).toBeOnTheScreen();
    expect(screen.getByText(/^The poster shows the deck's four dearest cards\./)).toBeOnTheScreen();
    await user.press(
      screen.getByRole("button", { name: "Highlight Krenko, Mob Boss on the poster" }),
    );
    expect(await screen.findByText(/^1 of 4 highlights picked\./)).toBeOnTheScreen();
    expect(within(poster).getByLabelText("Card highlights")).toHaveTextContent("Krenko, Mob Boss");
    await user.press(screen.getByRole("button", { name: "Highlight Sol Ring on the poster" }));
    expect(within(poster).getByLabelText("Card highlights")).toHaveTextContent(
      "Krenko, Mob BossSol Ring",
    );
    expect((await store.readAll()).at(-1)).toMatchObject({ type: "deck.highlights-set" });
    // What is kept beside the deck cannot be picked.
    expect(screen.queryByRole("button", { name: /^Highlight Lightning Bolt/ })).toBeNull();
    await user.press(screen.getByRole("button", { name: "Stop highlighting Krenko, Mob Boss" }));
    await user.press(screen.getByRole("button", { name: "Stop highlighting Sol Ring" }));
    expect(
      await screen.findByText(/^The poster shows the deck's four dearest cards\./),
    ).toBeOnTheScreen();
  });

  it("saves the poster as a picture named after the deck, and says when it could not", async () => {
    expect(pictureName("Krenko's Goblins!")).toBe("Krenko-s-Goblins-spotlight");
    expect(pictureName("???")).toBe("spotlight");
    const warn = jest.spyOn(console, "warn").mockImplementation(() => undefined);
    mockSavePicture.mockRejectedValueOnce(new Error("no room")).mockResolvedValue(undefined);
    await renderApp({ at: "/", seed: async (vault) => void (await goblins(vault)) });
    const user = userEvent.setup();
    await user.press(await screen.findByRole("link", { name: /Goblins/ }));
    await user.press(
      await screen.findByRole("button", { name: "Spotlight on Goblins: the deck as a poster" }),
    );
    const save = { name: "Save as a picture: the poster of Goblins" };
    await user.press(await screen.findByRole("button", save));
    expect(await screen.findByRole("alert")).toHaveTextContent(
      "The picture could not be made. Try again.",
    );
    await user.press(screen.getByRole("button", save));
    expect(screen.queryByRole("alert")).toBeNull();
    expect(mockSavePicture).toHaveBeenCalledTimes(2);
    expect(mockSavePicture.mock.calls.at(-1)?.[1]).toBe("Goblins-spotlight");
    warn.mockRestore();
  });

  it("shows someone else's public deck by its link, and says when there is none", async () => {
    // Another collection's deck, as the server would send it.
    const theirs = testDeps();
    const other = await Vault.open(theirs);
    const deckId = await goblins(other);
    const sent: PublicDeck = publicDeck(other.decks()[0]!, other.copies(), "Azula_99");

    const deps = testDeps();
    const loadShared = (id: string) =>
      id === deckId
        ? Promise.resolve(sent)
        : Promise.reject(new VaultError("PUBLIC_DECK_NOT_FOUND"));
    await renderApp({
      at: `/d/${deckId}`,
      deps,
      services: Promise.resolve(
        testServices(deps, { loadShared: { ...noShared, deck: loadShared } }),
      ),
    });
    expect(await screen.findByRole("heading", { name: "Krenko, Mob Boss" })).toBeOnTheScreen();
    expect(screen.getByText("Public deck · Commander")).toBeOnTheScreen();
    expect(screen.getByText("by @Azula_99")).toBeOnTheScreen();
    expect(screen.getByLabelText("QR code of the link to Goblins")).toBeOnTheScreen();
    // A visitor picks nothing.
    expect(screen.queryByRole("button", { name: /^Highlight / })).toBeNull();
    expect(await screen.findByLabelText("Artifacts")).toHaveTextContent(/3 Sol Ring/);
    // Looking at it adds nothing to the viewer's own collection.
    expect(await deps.store.readAll()).toHaveLength(0);
  });

  it("says so when a link leads to no public deck", async () => {
    const deps = testDeps();
    const loadShared = () => Promise.reject(new VaultError("PUBLIC_DECK_NOT_FOUND"));
    await renderApp({
      at: "/d/nothing-here",
      deps,
      services: Promise.resolve(
        testServices(deps, { loadShared: { ...noShared, deck: loadShared } }),
      ),
    });
    expect(await screen.findByRole("alert")).toHaveTextContent(
      /^There is no public deck at this link/,
    );
  });
});

describe("public binders (decision mtg-i1y.122)", () => {
  async function rares(vault: Vault) {
    const binderId = await vault.createBinder("Rares");
    const pocket = (page: number, column: number) =>
      ({ kind: "binder", binderId, page, row: 1, column }) as const;
    await vault.addCopy({
      printingId: card("Sol Ring").id,
      attributes: { finish: "nonfoil", condition: "LP", language: "de" },
      to: pocket(1, 2),
    });
    await vault.addCopy({
      printingId: card("Counterspell").id,
      attributes: { ...nm, finish: "foil" },
      to: pocket(4, 1),
    });
    return binderId;
  }

  it("is private until its owner makes it public in two steps, then shows its link", async () => {
    const { store } = await renderApp({
      at: "/binders",
      seed: async (vault) => void (await rares(vault)),
    });
    const user = userEvent.setup();
    const [open] = await screen.findAllByRole("link", { name: "Open binder Rares" });
    await user.press(open!);
    expect(await screen.findByText("Private: only you see this binder.")).toBeOnTheScreen();
    await user.press(
      screen.getByRole("button", { name: "Make Rares public, after a look at what that shows" }),
    );
    expect(screen.getByText(/^Anyone with the link sees its name, its pages/)).toBeOnTheScreen();
    expect((await store.readAll()).some((event) => event.type === "binder.shared")).toBe(false);
    await user.press(screen.getByRole("button", { name: "Make Rares public" }));
    expect(await screen.findByLabelText("Link to the public binder")).toHaveTextContent(
      /^https:\/\/vault\.dualityheart\.com\/b\/.+/,
    );
    await user.press(screen.getByRole("button", { name: "Hide the link and QR code of Rares" }));
    expect(screen.queryByLabelText("Link to the public binder")).toBeNull();
    await user.press(screen.getByRole("button", { name: "Show the link and QR code of Rares" }));
    expect(screen.getByLabelText("QR code of the link to Rares")).toBeOnTheScreen();
    await user.press(screen.getByRole("button", { name: "Make Rares private" }));
    expect(await screen.findByText("Private: only you see this binder.")).toBeOnTheScreen();
    expect((await store.readAll()).at(-1)).toMatchObject({ type: "binder.shared", public: false });
  });

  it("shows someone else's binder page by page and as a list, with condition, language and price", async () => {
    const other = await Vault.open(testDeps());
    const binderId = await rares(other);
    const sent = publicBinder(other.binders()[0]!, other.copies(), "Azula_99");
    const deps = testDeps();
    await renderApp({
      at: `/b/${binderId}`,
      deps,
      services: Promise.resolve(
        testServices(deps, {
          loadShared: { ...noShared, binder: () => Promise.resolve(sent) },
        }),
      ),
    });
    const user = userEvent.setup();
    expect(await screen.findByRole("heading", { name: "Rares" })).toBeOnTheScreen();
    expect(screen.getByText("by @Azula_99")).toBeOnTheScreen();
    expect(screen.getByLabelText("QR code of the link to Rares")).toBeOnTheScreen();
    // Only the pages that hold cards: 1, then 4.
    expect(await screen.findByText("Page 1 · 1 of 2")).toBeOnTheScreen();
    expect(screen.getByRole("button", { name: "Previous page" })).toBeDisabled();
    await user.press(screen.getByRole("button", { name: "Look at Sol Ring" }));
    expect(screen.getByLabelText("Card looked at")).toHaveTextContent(
      /^Sol RingCMM #410Non-foil · LP · German/,
    );
    await user.press(screen.getByRole("button", { name: "Next page" }));
    expect(screen.getByText("Page 4 · 2 of 2")).toBeOnTheScreen();
    expect(screen.queryByLabelText("Card looked at")).toBeNull();
    expect(screen.getByRole("button", { name: "Look at Counterspell" })).toBeOnTheScreen();

    await user.press(screen.getByRole("button", { name: "List" }));
    const list = screen.getByLabelText("Cards in the binder");
    expect(list).toHaveTextContent(/^Counterspell.*Foil · NM · English.*Sol Ring/);
    await user.type(screen.getByLabelText("Find a card in this binder"), "sol");
    expect(list).not.toHaveTextContent(/Counterspell/);
    await user.type(screen.getByLabelText("Find a card in this binder"), "zzz");
    expect(screen.getByText("No card here has that name.")).toBeOnTheScreen();
    expect(await deps.store.readAll()).toHaveLength(0);
  });

  it("says so when a link leads to no public binder", async () => {
    const deps = testDeps();
    const binder = () => Promise.reject(new VaultError("PUBLIC_BINDER_NOT_FOUND"));
    await renderApp({
      at: "/b/nothing-here",
      deps,
      services: Promise.resolve(testServices(deps, { loadShared: { ...noShared, binder } })),
    });
    expect(await screen.findByRole("alert")).toHaveTextContent(
      /^There is no public binder at this link/,
    );
  });
});
