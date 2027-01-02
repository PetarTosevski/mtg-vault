import { afterEach, describe, expect, it, jest } from "@jest/globals";
import { fixturePrintings } from "@mtg/core/fakes";
import type { Vault } from "@mtg/core";
import { act, screen, userEvent } from "@testing-library/react-native";
import type * as React from "react";
import { testCamera } from "../../testing/camera-stub.tsx";
import { go, renderApp } from "../../testing/render-app.tsx";

const mockAwake = new Set<string>();
jest.mock("expo-keep-awake", () => {
  const { useEffect } = jest.requireActual<typeof React>("react");
  return {
    useKeepAwake: (tag: string) =>
      useEffect(() => {
        mockAwake.add(tag);
        return () => void mockAwake.delete(tag);
      }, [tag]),
  };
});

const BOLT_M10 = ["Lightning Bolt R", "Instant", "146/249 C", "M10 • EN Christopher Moeller"];
const SOL = ["Sol Ring 1", "Artifact", "U 0410", "CMM • EN Mike Bierek"];

/** One reading of the camera, and the matching that follows it. */
async function see(lines: readonly string[]) {
  await act(async () => {
    testCamera.see(lines);
    await Promise.resolve();
  });
}
/** A card held still: two readings agree on it. */
async function hold(lines: readonly string[]) {
  await see(lines);
  await see(lines);
}

const SINGLE = "Scan one at a time: each card waits for you";

describe("scanning one card at a time", () => {
  afterEach(() => testCamera.allow("granted"));

  it("is reached from Add cards on a phone", async () => {
    const user = userEvent.setup();
    await renderApp({ at: "/add", width: 390 });
    await go(user, "Scan cards");
    expect(await screen.findByRole("heading", { name: "Scan cards" })).toBeOnTheScreen();
    expect(screen.getByLabelText("Camera")).toBeOnTheScreen();
  });

  it("keeps the screen on while the camera is shown, and only then", async () => {
    testCamera.allow("ask");
    const user = userEvent.setup();
    await renderApp({ at: "/scan", width: 390 });
    const allow = await screen.findByRole("button", { name: "Allow the camera" });
    expect(mockAwake.size).toBe(0);
    await user.press(allow);
    await screen.findByLabelText("Camera");
    expect([...mockAwake]).toEqual(["scan"]);
    await user.press(screen.getByRole("link", { name: "Back to adding cards" }));
    await screen.findByRole("heading", { name: "Add cards" });
    expect(mockAwake.size).toBe(0);
  });

  it("offers the printing read off the card, and adds it to Unfiled once confirmed", async () => {
    const user = userEvent.setup();
    const deps = await renderApp({ at: "/scan", width: 390 });
    await screen.findByLabelText("Camera");
    await user.press(screen.getByRole("button", { name: SINGLE }));
    await hold(BOLT_M10);
    expect(await screen.findByRole("heading", { name: "Lightning Bolt" })).toBeOnTheScreen();
    expect(screen.getByText("M10 · #146")).toBeOnTheScreen();
    expect(await deps.store.readAll()).toHaveLength(0);

    await user.press(
      await screen.findByRole("button", { name: "Add Lightning Bolt (M10 146) to Unfiled" }),
    );
    expect(await screen.findByText("Lightning Bolt (M10 · #146) is in Unfiled.")).toBeOnTheScreen();
    expect(await deps.store.readAll()).toMatchObject([
      {
        type: "copy.added",
        printingId: "435589bb-27c6-4a6d-9d63-394d5092b9d8",
        attributes: { finish: "nonfoil", condition: "NM", language: "en" },
        to: { kind: "unfiled" },
      },
    ]);
    // The card still lies there: it is not offered a second time.
    await hold(BOLT_M10);
    expect(screen.queryByRole("heading", { name: "Lightning Bolt" })).toBeNull();
  });

  it("offers nothing on one reading alone, or when the text names no card", async () => {
    const user = userEvent.setup();
    await renderApp({ at: "/scan", width: 390 });
    await screen.findByLabelText("Camera");
    await user.press(screen.getByRole("button", { name: SINGLE }));
    await see(SOL);
    await hold(["Draw a card.", "2/2"]);
    await see(SOL);
    expect(screen.queryByRole("heading", { name: "Sol Ring" })).toBeNull();
    expect(screen.getByText(/Hold one card in the frame/)).toBeOnTheScreen();
  });

  it("changes the printing before adding", async () => {
    const user = userEvent.setup();
    const deps = await renderApp({ at: "/scan", width: 390 });
    await screen.findByLabelText("Camera");
    await user.press(screen.getByRole("button", { name: SINGLE }));
    await hold(["Lightning Bolt", "Instant"]);
    expect(await screen.findByText("LEA · #161")).toBeOnTheScreen();
    await user.press(screen.getByRole("button", { name: "Other printings of Lightning Bolt" }));
    await user.press(
      await screen.findByRole("button", { name: "Choose Lightning Bolt (M10 146)" }),
    );
    await user.press(
      await screen.findByRole("button", { name: "Add Lightning Bolt (M10 146) to Unfiled" }),
    );
    await screen.findByText("Lightning Bolt (M10 · #146) is in Unfiled.");
    expect(await deps.store.readAll()).toMatchObject([
      { printingId: "435589bb-27c6-4a6d-9d63-394d5092b9d8" },
    ]);
  });

  it("looks again after 'Not this card', and offers the card once another was seen or it was taken away", async () => {
    const user = userEvent.setup();
    const deps = await renderApp({ at: "/scan", width: 390 });
    await screen.findByLabelText("Camera");
    await user.press(screen.getByRole("button", { name: SINGLE }));
    await hold(SOL);
    await user.press(await screen.findByRole("button", { name: "Not this card" }));
    await hold(SOL);
    expect(screen.queryByRole("heading", { name: "Sol Ring" })).toBeNull();
    expect(await deps.store.readAll()).toHaveLength(0);

    await hold(BOLT_M10);
    await user.press(await screen.findByRole("button", { name: "Not this card" }));
    await hold(SOL);
    expect(await screen.findByRole("heading", { name: "Sol Ring" })).toBeOnTheScreen();
    await user.press(screen.getByRole("button", { name: "Not this card" }));

    for (let reading = 0; reading < 5; reading++) await see([]);
    await hold(SOL);
    expect(await screen.findByRole("heading", { name: "Sol Ring" })).toBeOnTheScreen();
  });

  it("asks for the camera only when the user says so", async () => {
    const user = userEvent.setup();
    testCamera.allow("ask");
    await renderApp({ at: "/scan", width: 390 });
    expect(screen.queryByLabelText("Camera")).toBeNull();
    await user.press(await screen.findByRole("button", { name: "Allow the camera" }));
    expect(await screen.findByLabelText("Camera")).toBeOnTheScreen();
  });

  it("says where to allow the camera once the phone no longer asks", async () => {
    testCamera.allow("denied");
    await renderApp({ at: "/scan", width: 390 });
    expect(await screen.findByRole("button", { name: "Open settings" })).toBeOnTheScreen();
    expect(screen.queryByLabelText("Camera")).toBeNull();
  });
});

const [solCard, boltCard] = fixturePrintings;

/** A card held until three readings agree, which adds it when cards add themselves. */
async function pass(lines: readonly string[]) {
  await hold(lines);
  await see(lines);
}
const start = async (seed?: (vault: Vault) => Promise<void>) => {
  const deps = await renderApp({ at: "/scan", width: 390, ...(seed && { seed }) });
  await screen.findByLabelText("Camera");
  const types = async () => (await deps.store.readAll()).map((event) => event.type);
  return { ...deps, user: userEvent.setup(), types };
};

describe("scanning one card after another", () => {
  it("adds each card by itself, once while it lies there, and takes the last one back", async () => {
    const { store, user } = await start();
    await hold(BOLT_M10);
    expect(await store.readAll()).toHaveLength(0);
    await see(BOLT_M10);
    expect(await screen.findByText("Lightning Bolt (M10 · #146) is in Unfiled.")).toBeOnTheScreen();
    // Still there, now read without its set code: the same card, not another printing.
    await pass(["Lightning Bolt", "Instant"]);
    // A card misread once in between is no other card.
    await see(SOL);
    await pass(BOLT_M10);
    expect(await store.readAll()).toHaveLength(1);

    await pass(SOL);
    expect(await screen.findByText("Sol Ring (CMM · #410) is in Unfiled.")).toBeOnTheScreen();
    expect(screen.getByRole("heading", { name: "Scanned now · 2" })).toBeOnTheScreen();
    await user.press(screen.getByRole("button", { name: "Undo scanning Sol Ring" }));
    expect(await screen.findByText("Sol Ring was taken back.")).toBeOnTheScreen();
    expect(screen.getByRole("heading", { name: "Scanned now · 1" })).toBeOnTheScreen();
    expect((await store.readAll()).at(-1)).toMatchObject({
      type: "copy.removed",
      removal: { kind: "mistake" },
    });

    await user.press(screen.getByRole("button", { name: "Add one more Lightning Bolt" }));
    expect(await screen.findByRole("heading", { name: "Scanned now · 2" })).toBeOnTheScreen();
  });

  it("counts a second copy once the first was taken away", async () => {
    const { store } = await start();
    await pass(SOL);
    for (let reading = 0; reading < 5; reading++) await see([]);
    await pass(SOL);
    expect(await screen.findByRole("heading", { name: "Scanned now · 2" })).toBeOnTheScreen();
    expect(await store.readAll()).toHaveLength(2);
  });

  it("files by the rules until told not to, and then where the user chose", async () => {
    const { user } = await start(async (vault) => {
      await vault.createBinder("Red", { kind: "colours", identity: "R" });
      await vault.createBox("Bulk", []);
    });
    await pass(BOLT_M10);
    expect(
      await screen.findByText("Lightning Bolt (M10 · #146) is in Red, page 1, row 1, column 1."),
    ).toBeOnTheScreen();
    // No rule fits a colourless card: it goes to the chosen place.
    await pass(SOL);
    expect(await screen.findByText("Sol Ring (CMM · #410) is in Unfiled.")).toBeOnTheScreen();

    await user.press(screen.getByRole("button", { name: /^Scan settings/ }));
    await user.press(
      screen.getByRole("button", { name: "Put scanned cards where my filing rules say" }),
    );
    await user.press(screen.getByRole("button", { name: "Change where new cards go" }));
    await user.press(screen.getByRole("button", { name: "New cards go to Bulk" }));
    await pass(BOLT_M10);
    expect(await screen.findByText("Lightning Bolt (M10 · #146) is in Bulk.")).toBeOnTheScreen();
  });

  it("puts a wishlisted card in its deck, and undo puts the wish back", async () => {
    const { user, types } = await start(async (vault) => {
      const deckId = await vault.createDeck("Burn", "modern", "list");
      await vault.listCard(deckId, boltCard!.id);
      await vault.addWish({ printingId: boltCard!.id, decks: [deckId] });
    });
    await pass(BOLT_M10);
    expect(await screen.findByText("Lightning Bolt (M10 · #146) is in Burn.")).toBeOnTheScreen();
    expect((await types()).slice(-2)).toEqual(["copy.added", "wish.removed"]);
    await user.press(screen.getByRole("button", { name: "Undo scanning Lightning Bolt" }));
    await screen.findByText("Lightning Bolt was taken back.");
    expect((await types()).slice(-2)).toEqual(["copy.removed", "wish.added"]);
  });

  it("asks which deck gets a card two decks wished for, and can set it aside", async () => {
    const { store, user } = await start(async (vault) => {
      for (const name of ["Artifacts", "Goblins"]) {
        const deckId = await vault.createDeck(name, "commander");
        await vault.addWish({ printingId: solCard!.id, decks: [deckId] });
      }
    });
    await pass(SOL);
    expect(
      await screen.findByRole("heading", { name: "Which deck gets Sol Ring?" }),
    ).toBeOnTheScreen();
    // The camera waits for the answer.
    await pass(BOLT_M10);
    await user.press(screen.getByRole("button", { name: "Put Sol Ring in Goblins" }));
    expect(await screen.findByText("Sol Ring (CMM · #410) is in Goblins.")).toBeOnTheScreen();

    await pass(BOLT_M10);
    await pass(SOL);
    // Only Artifacts still wishes for one, so it is not asked again.
    expect(await screen.findByText("Sol Ring (CMM · #410) is in Artifacts.")).toBeOnTheScreen();
    expect((await store.readAll()).filter((e) => e.type === "copy.added")).toHaveLength(3);
  });

  it("turns the phone's light on and off", async () => {
    const { user } = await start();
    await user.press(screen.getByRole("button", { name: "Turn the light on" }));
    expect(screen.getByTestId("camera-light-on")).toBeOnTheScreen();
    await user.press(screen.getByRole("button", { name: "Turn the light off" }));
    expect(screen.getByTestId("camera-light-off")).toBeOnTheScreen();
  });
});
