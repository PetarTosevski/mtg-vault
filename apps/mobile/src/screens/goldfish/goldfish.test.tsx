import { describe, expect, it } from "@jest/globals";
import type { Vault } from "@mtg/core";
import { fixturePrintings } from "@mtg/core/fakes";
import { screen, userEvent } from "@testing-library/react-native";
import { renderApp } from "../../testing/render-app.tsx";

const sol = fixturePrintings.find(({ name }) => name === "Sol Ring");
const bolt = fixturePrintings.find(({ name }) => name === "Lightning Bolt");
const krenko = fixturePrintings.find(({ name }) => name === "Krenko, Mob Boss");
if (!sol || !bolt || !krenko) throw new Error("fixture printings changed");
const nm = { finish: "nonfoil", condition: "NM", language: "en" } as const;
const DECK = "d-goldfish";

/** Krenko leads twenty Sol Rings and Bolts, with a token to make. */
async function deckOf(vault: Vault) {
  const deckId = await vault.createDeck("Goblins", "commander");
  await vault.addCopy({
    printingId: krenko!.id,
    attributes: nm,
    to: { kind: "deck", deckId, part: "commander" },
  });
  for (let n = 0; n < 20; n++)
    await vault.addCopy({
      printingId: (n % 2 === 0 ? sol! : bolt!).id,
      attributes: nm,
      to: { kind: "deck", deckId, part: "main" },
    });
  await vault.linkToken(deckId, bolt!.id);
  return deckId;
}

async function show() {
  let deckId = DECK;
  await renderApp({
    at: "/",
    seed: async (vault) => {
      deckId = await deckOf(vault);
    },
  });
  const user = userEvent.setup();
  await user.press(await screen.findByRole("link", { name: /Goblins/ }));
  await user.press(await screen.findByRole("button", { name: "Goldfish Goblins: play it alone" }));
  await screen.findByText("Opening hand");
  return { user, deckId };
}
const press = async (user: ReturnType<typeof userEvent.setup>, name: string | RegExp) =>
  user.press(await screen.findByRole("button", { name }));
const inHand = () => screen.queryAllByRole("button", { name: /, in hand/ });
const rings = () => screen.getAllByRole("button", { name: /^Sol Ring, in hand/ });
const onTable = () => screen.queryAllByRole("button", { name: /, on the battlefield/ });

/** Puts a card of the hand down without paying for it. */
async function play(user: ReturnType<typeof userEvent.setup>, card = rings()[0]!) {
  await user.press(card);
  await press(user, /^Put .* down without paying$/);
}

describe("goldfish (decision mtg-i1y.117)", () => {
  it("deals seven with the commander apart, and takes London mulligans, the first free", async () => {
    const { user } = await show();
    expect(inHand()).toHaveLength(7);
    expect(
      screen.getByRole("button", { name: "Krenko, Mob Boss, in the command zone" }),
    ).toBeOnTheScreen();
    expect(screen.getByRole("button", { name: "Library: 13 cards" })).toBeOnTheScreen();
    expect(screen.getByText("Life 40")).toBeOnTheScreen();

    await press(user, "Take a mulligan");
    expect(await screen.findByText(/This mulligan is free/)).toBeOnTheScreen();
    await press(user, "Take a mulligan");
    expect(
      await screen.findByText(/^Pick 1 card to put on the bottom \(0 picked\)/),
    ).toBeOnTheScreen();
    expect(screen.getByRole("button", { name: "Keep this hand" })).toBeDisabled();
    await user.press(inHand()[0]!);
    expect(await screen.findByRole("button", { name: /going to the bottom/ })).toBeOnTheScreen();
    await press(user, "Keep this hand");
    expect(await screen.findByText("Turn 1")).toBeOnTheScreen();
    expect(inHand()).toHaveLength(6);
    expect(screen.getByRole("button", { name: "Library: 14 cards" })).toBeOnTheScreen();
  });

  it("puts a card down, taps it with a press, and a turn untaps and draws; each step can be taken back", async () => {
    const { user } = await show();
    await press(user, "Keep this hand");
    await play(user);
    expect(await screen.findByText("Battlefield (1)")).toBeOnTheScreen();
    expect(inHand()).toHaveLength(6);

    await user.press(onTable()[0]!);
    expect(
      await screen.findByRole("button", { name: /on the battlefield, tapped/ }),
    ).toBeOnTheScreen();
    await press(user, /^Put a counter on /);
    expect(await screen.findByRole("button", { name: /tapped, 1 counter$/ })).toBeOnTheScreen();

    await press(user, "Next turn");
    expect(await screen.findByText("Turn 2")).toBeOnTheScreen();
    expect(screen.queryByRole("button", { name: /tapped/ })).toBeNull();
    expect(inHand()).toHaveLength(7);

    await press(user, "Take back the last thing done");
    expect(await screen.findByText("Turn 1")).toBeOnTheScreen();
    expect(screen.getByRole("button", { name: /tapped, 1 counter$/ })).toBeOnTheScreen();
    expect(inHand()).toHaveLength(6);
  });

  it("taps for a card as it is played, shows before what it would tap, and refuses what cannot be paid (decision mtg-i1y.123)", async () => {
    const { user } = await show();
    await press(user, "Keep this hand");
    await user.press(rings()[0]!);
    await press(user, /^Play Sol Ring/);
    expect(await screen.findByText("There is not enough mana for Sol Ring.")).toBeOnTheScreen();
    await press(user, "Put Sol Ring down without paying");
    await user.press(rings()[0]!);
    expect(
      await screen.findByRole("button", { name: /battlefield, would be tapped for 2 colourless$/ }),
    ).toBeOnTheScreen();
    await press(user, /^Play Sol Ring/);
    expect(await screen.findByText("Battlefield (2)")).toBeOnTheScreen();
    expect(screen.getAllByRole("button", { name: /battlefield, tapped/ })).toHaveLength(1);
    // A Sol Ring makes two and one was spent: the other floats, and goes with the phase.
    expect(screen.getByLabelText("Mana floating: 1 colourless")).toBeOnTheScreen();
    await press(user, "To combat");
    expect(screen.queryByLabelText(/^Mana floating/)).toBeNull();
    await press(user, "To second main");
    expect(screen.queryByRole("button", { name: /^To / })).toBeNull();
  });

  it("floats mana tapped by hand, which can be taken back or added for what is not read", async () => {
    const { user } = await show();
    await press(user, "Keep this hand");
    await play(user, rings()[0]);
    await user.press(onTable()[0]!);
    expect(await screen.findByLabelText("Mana floating: 2 colourless")).toBeOnTheScreen();
    await press(user, "Take back the mana tapped by hand");
    expect(screen.queryByLabelText(/^Mana floating/)).toBeNull();
    expect(screen.queryByRole("button", { name: /battlefield, tapped/ })).toBeNull();

    await press(user, "Open the table's menu");
    await press(user, "Add 1 red mana");
    expect(await screen.findByLabelText("Mana floating: 1 red")).toBeOnTheScreen();
    await press(user, "Take away 1 red mana");
    expect(screen.queryByLabelText(/^Mana floating/)).toBeNull();
    await press(user, "Add 1 red mana");
    await press(user, "Close: Goblins");
    await user.press(screen.getAllByRole("button", { name: /^Lightning Bolt, in hand/ })[0]!);
    await press(user, /^Play Lightning Bolt/);
    expect(await screen.findByRole("button", { name: "Graveyard: 1 card" })).toBeOnTheScreen();
  });

  it("moves cards to the piles, casts the commander with its tax counted, and makes the deck's tokens", async () => {
    const { user } = await show();
    await press(user, "Keep this hand");
    await user.press(inHand()[0]!);
    await press(user, /^Move .* to the graveyard$/);
    expect(await screen.findByRole("button", { name: "Graveyard: 1 card" })).toBeOnTheScreen();
    await user.press(inHand()[0]!);
    await press(user, /^Move .* to exile$/);
    expect(await screen.findByRole("button", { name: "Exile: 1 card" })).toBeOnTheScreen();
    await user.press(inHand()[0]!);
    await press(user, /on the bottom of the library$/);
    expect(await screen.findByRole("button", { name: "Library: 14 cards" })).toBeOnTheScreen();

    await press(user, "Krenko, Mob Boss, in the command zone");
    await press(user, "Put Krenko, Mob Boss down without paying");
    await press(user, "Krenko, Mob Boss, on the battlefield");
    await press(user, "Return Krenko, Mob Boss to the command zone");
    expect(await screen.findByText("Tax: 2 more")).toBeOnTheScreen();

    await press(user, "Open the table's menu");
    await press(user, "Make a Lightning Bolt token");
    await press(user, "Close: Goblins");
    expect(await screen.findByText("Battlefield (1)")).toBeOnTheScreen();
    await press(user, "Lose 1 life");
    expect(await screen.findByText("Life 39")).toBeOnTheScreen();
  });

  it("looks at the top of the library, searches it and shuffles", async () => {
    const { user } = await show();
    await press(user, "Keep this hand");
    await press(user, "Library: 13 cards");
    expect(screen.queryAllByRole("button", { name: /, in the library/ })).toHaveLength(0);
    await press(user, "Look at the top card");
    expect(await screen.findAllByRole("button", { name: /, in the library/ })).toHaveLength(1);
    await press(user, "Search the library");
    expect(await screen.findAllByRole("button", { name: /, in the library/ })).toHaveLength(13);
    await press(user, "Shuffle the library");
    expect(screen.queryAllByRole("button", { name: /, in the library/ })).toHaveLength(0);
  });

  it("keeps the game when the screen is left, and deals a new one when asked", async () => {
    const { user } = await show();
    await press(user, "Keep this hand");
    await press(user, "Next turn");
    await press(user, "Next turn");
    expect(await screen.findByText("Turn 3")).toBeOnTheScreen();
    await user.press(screen.getByRole("link", { name: "Back to the deck" }));
    await press(user, "Goldfish Goblins: play it alone");
    expect(await screen.findByText("Turn 3")).toBeOnTheScreen();
    expect(inHand()).toHaveLength(9);

    await press(user, "Open the table's menu");
    await press(user, "Shuffle up a new game");
    expect(await screen.findByText("Opening hand")).toBeOnTheScreen();
    expect(inHand()).toHaveLength(7);
  });

  it("shows the odds of a thousand opening hands", async () => {
    const { user } = await show();
    await press(user, "Open the table's menu");
    expect(await screen.findByText("1000 opening hands dealt, no mulligans.")).toBeOnTheScreen();
    expect(screen.getByText("0.0 lands in seven on average.")).toBeOnTheScreen();
    expect(screen.getByText(/^turn 1: 0%/)).toBeOnTheScreen();
    await press(user, "Deal another thousand hands");
    expect(screen.getByText("0 lands")).toBeOnTheScreen();
  });

  it("says so for a deck without cards", async () => {
    await renderApp({
      at: "/",
      seed: async (vault) => void (await vault.createDeck("Empty", "modern")),
    });
    const user = userEvent.setup();
    await user.press(await screen.findByRole("link", { name: /Empty/ }));
    await press(user, "Goldfish Empty: play it alone");
    expect(await screen.findByText(/This deck has no cards yet/)).toBeOnTheScreen();
  });
});
