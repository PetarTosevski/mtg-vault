import { describe, expect, it, jest } from "@jest/globals";
import { SyncedCatalog, Vault } from "@mtg/core";
import type { RefusedChange } from "@mtg/core";
import {
  FakeCatalogServer,
  InMemoryCatalogCache,
  SequentialIds,
  catalogFileOf,
  fixturePrintings,
} from "@mtg/core/fakes";
import { EventId } from "@mtg/protocol";
import { act, screen, userEvent } from "@testing-library/react-native";
import type { AppServices } from "../services.ts";
import { renderApp, testDeps, testServices } from "../testing/render-app.tsx";
import { OPEN_TIMEOUT_MS } from "../vault-context.tsx";

// The device's region picks the price source; tests choose it.
let mockRegion: string | null = "US";
jest.mock("../region", () => ({ deviceRegion: () => mockRegion }));

const deps = testDeps;
const renderScreen = (
  d = deps(),
  services: Promise<AppServices> = Promise.resolve(testServices(d)),
  at = "/add",
) => renderApp({ deps: d, services, at });

const fakeAccount = (pending = 0) => ({
  username: "tester",
  setUsername: jest.fn(() => Promise.resolve()),
  pendingChanges: jest.fn(() => Promise.resolve(pending)),
  signOut: jest.fn(() => Promise.resolve()),
});

describe("the app", () => {
  it("starts with nothing in Unfiled", async () => {
    await renderScreen();
    expect(await screen.findByLabelText("Unfiled: 0 cards")).toBeOnTheScreen();
  });

  it("adds a searched card to Unfiled", async () => {
    const user = userEvent.setup();
    const d = await renderScreen();
    await user.type(await screen.findByLabelText("Search cards"), "Sol Ring");
    await user.press(await screen.findByRole("button", { name: "Add Sol Ring (CMM) to Unfiled" }));
    expect(await screen.findByLabelText("Unfiled: 1 card")).toBeOnTheScreen();
    expect(await d.store.readAll()).toHaveLength(1);
  });

  it("folds Unfiled away and opens it again, keeping its count in view", async () => {
    const user = userEvent.setup();
    await renderScreen();
    await user.type(await screen.findByLabelText("Search cards"), "Sol Ring");
    await user.press(await screen.findByRole("button", { name: "Add Sol Ring (CMM) to Unfiled" }));
    const unfiled = await screen.findByRole("button", { name: "Unfiled: 1 card", expanded: true });
    expect(screen.getByRole("button", { name: "Open Sol Ring in Unfiled" })).toBeOnTheScreen();

    await user.press(unfiled);
    expect(screen.getByRole("button", { name: "Unfiled: 1 card", expanded: false })).toBe(unfiled);
    expect(screen.queryByRole("button", { name: "Open Sol Ring in Unfiled" })).toBeNull();

    await user.press(unfiled);
    expect(screen.getByRole("button", { name: "Open Sol Ring in Unfiled" })).toBeOnTheScreen();
  });

  it("draws a full Unfiled fifty cards at a time (mtg-e3t.37)", async () => {
    const user = userEvent.setup();
    const d = deps();
    const vault = await Vault.open({ ...d, ids: new SequentialIds(500) });
    const copy = {
      printingId: fixturePrintings[0]!.id,
      attributes: { finish: "nonfoil", condition: "NM", language: "en" },
    } as const;
    await vault.importCopies(Array(70).fill(copy), { kind: "unfiled" });
    await renderScreen(d);
    expect(await screen.findByText("50 of 70 shown")).toBeOnTheScreen();
    const rows = () => screen.getAllByRole("button", { name: "Open Sol Ring in Unfiled" });
    expect(rows()).toHaveLength(50);
    await user.press(screen.getByRole("button", { name: "Show 20 more unfiled cards" }));
    expect(rows()).toHaveLength(70);
    expect(screen.queryByText(/ shown$/)).toBeNull();
  });

  it("shows the failure state when storage cannot open", async () => {
    const consoleError = jest.spyOn(console, "error").mockImplementation(() => undefined);
    await renderScreen(deps(), Promise.reject(new Error("no OPFS")));
    expect(await screen.findByRole("alert")).toBeOnTheScreen();
    expect(consoleError).toHaveBeenCalled();
    consoleError.mockRestore();
  });

  it("shows the failure state, not an endless spinner, when opening never finishes", async () => {
    const consoleError = jest.spyOn(console, "error").mockImplementation(() => undefined);
    try {
      await renderApp({ services: new Promise<never>(() => {}), fakeTimers: true });
      expect(screen.getByText("Loading")).toBeOnTheScreen();
      await act(async () => {
        await jest.advanceTimersByTimeAsync(OPEN_TIMEOUT_MS);
      });
      expect(screen.getByRole("alert")).toBeOnTheScreen();
      expect(consoleError).toHaveBeenCalledWith(
        expect.objectContaining({ code: "OPEN_TIMED_OUT" }),
      );
    } finally {
      consoleError.mockRestore();
      jest.useRealTimers();
    }
  });

  it("updates the count when another tab adds a card", async () => {
    const d = deps();
    let changed = () => {};
    await renderScreen(
      d,
      Promise.resolve(
        testServices(d, {
          onExternalChange: (listener: () => void) => {
            changed = listener;
            return () => undefined;
          },
        }),
      ),
    );
    expect(await screen.findByLabelText("Unfiled: 0 cards")).toBeOnTheScreen();
    const otherTab = await Vault.open({ ...d, ids: new SequentialIds(100) });
    await otherTab.addCopy({
      printingId: fixturePrintings[0]!.id,
      attributes: { finish: "nonfoil", condition: "NM", language: "en" },
    });
    await act(() => changed());
    expect(await screen.findByLabelText("Unfiled: 1 card")).toBeOnTheScreen();
  });

  it("signs out at once when nothing is waiting to be sent", async () => {
    const user = userEvent.setup();
    const account = fakeAccount(0);
    await renderApp({ at: "/me", account });
    await user.press(await screen.findByRole("button", { name: "Sign out" }));
    expect(account.signOut).toHaveBeenCalledTimes(1);
  });

  it("warns before signing out with unsent changes, and can stay signed in", async () => {
    const user = userEvent.setup();
    const account = fakeAccount(2);
    await renderApp({ at: "/me", account });
    await user.press(await screen.findByRole("button", { name: "Sign out" }));
    expect(await screen.findByRole("alert")).toHaveTextContent(/2 changes on this device/);
    expect(account.signOut).not.toHaveBeenCalled();

    await user.press(screen.getByRole("button", { name: "Stay signed in" }));
    expect(await screen.findByRole("button", { name: "Sign out" })).toBeOnTheScreen();
    expect(account.signOut).not.toHaveBeenCalled();

    await user.press(screen.getByRole("button", { name: "Sign out" }));
    await user.press(await screen.findByRole("button", { name: "Sign out anyway" }));
    expect(account.signOut).toHaveBeenCalledTimes(1);
  });

  it("shows an empty state when nothing matches", async () => {
    const user = userEvent.setup();
    await renderScreen();
    await user.type(await screen.findByLabelText("Search cards"), "zzz");
    expect(await screen.findByText("No cards match “zzz”.")).toBeOnTheScreen();
  });

  it("tells the user which change was undone after the server refused it, until dismissed", async () => {
    const user = userEvent.setup();
    const d = deps();
    let refuse: (refused: readonly RefusedChange[]) => void = () => {};
    const vault = await Vault.open(d);
    const binder = await vault.createBinder("Rares");
    const box = await vault.createBox("Bulk", []);
    const card = await vault.addCopy({
      printingId: fixturePrintings[0]!.id,
      attributes: { finish: "nonfoil", condition: "NM", language: "en" },
    });
    await renderScreen(
      d,
      Promise.resolve(
        testServices(d, {
          onRefused: (listener: (refused: readonly RefusedChange[]) => void) => {
            refuse = listener;
            return () => undefined;
          },
        }),
      ),
    );
    await screen.findByLabelText("Unfiled: 1 card");
    const at = "2026-12-07T12:00:00.000Z";
    await act(() =>
      refuse([
        {
          event: {
            schemaVersion: 1,
            id: EventId.parse(new SequentialIds(500).next()),
            at,
            type: "copy.moved",
            copyId: card,
            from: { kind: "unfiled" },
            to: { kind: "box", boxId: box, sectionId: null },
          },
          code: "COPY_NOT_THERE",
        },
        {
          event: {
            schemaVersion: 1,
            id: EventId.parse(new SequentialIds(600).next()),
            at,
            type: "copy.moved",
            copyId: card,
            from: { kind: "unfiled" },
            to: { kind: "binder", binderId: binder, page: 1, row: 1, column: 1 },
          },
          code: "POCKET_TAKEN",
        },
      ]),
    );
    const notice = await screen.findByRole("alert");
    expect(notice).toHaveTextContent(/2 changes on this device were undone/);
    expect(notice).toHaveTextContent(/Moving Sol Ring: another device had already moved it\./);
    expect(notice).toHaveTextContent(
      /Moving Sol Ring: another device had already filled that pocket\./,
    );

    await user.press(screen.getByRole("button", { name: "Dismiss the undone changes notice" }));
    expect(screen.queryByRole("alert")).toBeNull();
  });

  it("shows each card once and adds any of its printings from 'More printings'", async () => {
    const user = userEvent.setup();
    const d = await renderScreen();
    await user.type(await screen.findByLabelText("Search cards"), "bolt");
    // One result for Lightning Bolt, as its default printing (Alpha in the fixtures).
    expect(
      await screen.findByRole("button", { name: "Add Lightning Bolt (LEA) to Unfiled" }),
    ).toBeOnTheScreen();
    await user.press(screen.getByRole("button", { name: "More printings of Lightning Bolt" }));
    const list = await screen.findByLabelText("Printings of Lightning Bolt");
    expect(list).toHaveTextContent(/M10 · #146 · 2009/);
    expect(list).toHaveTextContent(/LEA · #161 · 1993 · default/);
    await user.press(
      screen.getByRole("button", { name: "Add Lightning Bolt (M10 146) to Unfiled" }),
    );
    expect(await screen.findByLabelText("Unfiled: 1 card")).toBeOnTheScreen();
    const [added] = await d.store.readAll();
    expect(added?.type === "copy.added" && added.printingId).toBe(fixturePrintings[3]!.id);

    await user.press(screen.getByRole("button", { name: "Hide printings of Lightning Bolt" }));
    expect(screen.queryByLabelText("Printings of Lightning Bolt")).toBeNull();
  });

  it("shows TCGplayer prices outside Europe, so a cheaper reprint is easy to pick", async () => {
    mockRegion = "US";
    const user = userEvent.setup();
    await renderScreen();
    await user.type(await screen.findByLabelText("Search cards"), "bolt");
    expect(await screen.findByText("$1200.00")).toBeOnTheScreen();
    await user.press(screen.getByRole("button", { name: "More printings of Lightning Bolt" }));
    const list = await screen.findByLabelText("Printings of Lightning Bolt");
    expect(list).toHaveTextContent(/M10 · #146 · 2009 · cheapest\$0\.95/);
    expect(list).toHaveTextContent(/LEA · #161 · 1993 · default\$1200\.00/);
    const cheapFirst = screen.getByRole("button", {
      name: "List the printings of Lightning Bolt cheapest first",
    });
    await user.press(cheapFirst);
    expect(cheapFirst).toBeSelected();
    expect(list).toHaveTextContent(/^M10.*LEA/);
  });

  it("shows Cardmarket prices in Europe; foil only without a non-foil price, and nothing without one", async () => {
    mockRegion = "DE";
    try {
      const user = userEvent.setup();
      await renderScreen();
      const search = await screen.findByLabelText("Search cards");
      await user.type(search, "sol ring");
      expect(await screen.findByText("€1.50")).toBeOnTheScreen();
      await user.clear(search);
      await user.type(search, "counterspell");
      expect(await screen.findByText("€12.50 foil")).toBeOnTheScreen();
      await user.clear(search);
      await user.type(search, "krenko");
      await screen.findByRole("button", { name: "Add Krenko, Mob Boss (FDN) to Unfiled" });
      expect(screen.queryByText(/[€$]/)).toBeNull();
    } finally {
      mockRegion = "US";
    }
  });

  it("says the card list is not here yet, and runs the search again once it is", async () => {
    const user = userEvent.setup();
    const server = new FakeCatalogServer();
    const catalog = await SyncedCatalog.open({ cache: new InMemoryCatalogCache(), source: server });
    const d = { ...deps(), catalog };
    await renderScreen(
      d,
      Promise.resolve(
        testServices(d, {
          catalogStatus: { current: () => catalog.status, onChange: (l) => catalog.onStatus(l) },
        }),
      ),
    );
    await user.type(await screen.findByLabelText("Search cards"), "sol");
    expect(await screen.findByRole("status")).toHaveTextContent(/has not downloaded yet/);
    expect(screen.queryByText(/No cards match/)).toBeNull();

    await server.publish(catalogFileOf(fixturePrintings));
    await act(() => catalog.update());
    expect(
      await screen.findByRole("button", { name: "Add Sol Ring (CMM) to Unfiled" }),
    ).toBeOnTheScreen();
    expect(screen.queryByRole("status")).toBeNull();
  });

  it("shows every printing as a grid on a wide window, and a card's other copies beside it (tracer D4)", async () => {
    const user = userEvent.setup();
    const [sol, boltLea, , boltM10] = fixturePrintings;
    const nm = { finish: "nonfoil", condition: "NM", language: "en" } as const;
    await renderApp({
      at: "/",
      seed: async (vault) => {
        const boxId = await vault.createBox("Bulk", []);
        await vault.addCopy({ printingId: sol!.id, attributes: nm });
        await vault.addCopy({ printingId: boltLea!.id, attributes: nm });
        await vault.addCopy({
          printingId: boltM10!.id,
          attributes: nm,
          to: { kind: "box", boxId, sectionId: null },
        });
      },
    });
    await user.press(
      await screen.findByRole("button", { name: "Lightning Bolt, 1 copy, Unfiled" }),
    );
    expect(await screen.findByText("Your copies · 2")).toBeOnTheScreen();
    await user.press(
      screen.getByRole("button", {
        name: "Show the copy in Bulk, M10 · Non-foil · NM · English",
      }),
    );
    expect(await screen.findByText("Now: Bulk")).toBeOnTheScreen();
    // A card with one copy has no list of others.
    await user.press(screen.getByRole("button", { name: "Sol Ring, 1 copy, Unfiled" }));
    expect(await screen.findByText("Now: Unfiled")).toBeOnTheScreen();
    expect(screen.queryByText(/^Your copies/)).toBeNull();
  });

  it("leads from a colour on a phone to its cards, and filters by any number of colours (tracer S2a)", async () => {
    const user = userEvent.setup();
    const [sol, bolt, counterspell] = fixturePrintings;
    const nm = { finish: "nonfoil", condition: "NM", language: "en" } as const;
    await renderApp({
      at: "/",
      width: 390,
      seed: async (vault) => {
        for (const printing of [sol!, bolt!, bolt!, counterspell!])
          await vault.addCopy({ printingId: printing.id, attributes: nm });
      },
    });
    await user.press(await screen.findByRole("link", { name: "Red, 2 cards" }));
    expect(
      await screen.findByRole("button", { name: "Lightning Bolt, 2 copies, Unfiled" }),
    ).toBeOnTheScreen();
    expect(screen.queryByRole("button", { name: /^Counterspell/ })).toBeNull();
    await user.press(screen.getByRole("button", { name: "Blue, 1 card" }));
    expect(screen.getByRole("button", { name: /^Counterspell/ })).toBeOnTheScreen();
    expect(screen.queryByRole("button", { name: /^Sol Ring/ })).toBeNull();
    await user.press(screen.getByRole("button", { name: "Red, 2 cards" }));
    await user.press(screen.getByRole("button", { name: "Blue, 1 card" }));
    expect(screen.getByRole("button", { name: /^Sol Ring/ })).toBeOnTheScreen();
  });

  it("searches your cards by what they are, where they are and their state (tracer S1a)", async () => {
    const user = userEvent.setup();
    const [sol, bolt, counterspell, , krenko] = fixturePrintings;
    const nm = { finish: "nonfoil", condition: "NM", language: "en" } as const;
    await renderApp({
      at: "/",
      seed: async (vault) => {
        for (const printing of [sol!, bolt!, counterspell!])
          await vault.addCopy({ printingId: printing.id, attributes: nm });
        const played = { ...nm, condition: "LP" } as const;
        const worn = await vault.addCopy({ printingId: bolt!.id, attributes: played });
        const boss = await vault.addCopy({ printingId: krenko!.id, attributes: nm });
        const deckId = await vault.createDeck("Goblins", "commander");
        await vault.moveCopy(boss, { kind: "deck", deckId, part: "main" });
        await vault.moveCopy(worn, { kind: "deck", deckId, part: "main" });
      },
    });
    const all = screen;
    const search = await all.findByLabelText("Search your cards");
    expect(all.getByText(/^A name, or t:goblin/)).toBeOnTheScreen();
    expect(
      await all.findByRole("button", { name: "Lightning Bolt, 2 copies, 2 places" }),
    ).toBeOnTheScreen();

    await user.type(search, "t:instant");
    expect(await all.findByRole("button", { name: /^Lightning Bolt/ })).toBeOnTheScreen();
    expect(all.getByRole("button", { name: /^Counterspell/ })).toBeOnTheScreen();
    expect(all.queryByRole("button", { name: /^Sol Ring/ })).toBeNull();
    expect(all.queryByRole("button", { name: /^Krenko/ })).toBeNull();
    expect(all.queryByText(/^A name, or t:goblin/)).toBeNull();

    // The colour filter still applies, and a printing counts only the copies that match.
    await user.press(all.getByRole("button", { name: "Blue, 1 card" }));
    expect(all.queryByRole("button", { name: /^Lightning Bolt/ })).toBeNull();
    expect(all.getByRole("button", { name: /^Counterspell/ })).toBeOnTheScreen();
    await user.press(all.getByRole("button", { name: "Blue, 1 card" }));
    await user.clear(search);
    await user.type(search, "deck:gob cond:lp");
    expect(
      await all.findByRole("button", { name: "Lightning Bolt, 1 copy, Goblins" }),
    ).toBeOnTheScreen();
    expect(all.queryByRole("button", { name: /^Krenko/ })).toBeNull();

    await user.clear(search);
    await user.type(search, "in:deck a:rush");
    expect(await all.findByText("Not understood, so left out: a:rush")).toBeOnTheScreen();
    expect(all.getByRole("button", { name: /^Krenko/ })).toBeOnTheScreen();
    expect(all.queryByRole("button", { name: /^Counterspell/ })).toBeNull();

    // Rules text, colours and costs come with the card list (tracer S1b).
    await user.clear(search);
    await user.type(search, "o:goblin m:rr pow>=3");
    expect(await all.findByRole("button", { name: /^Krenko/ })).toBeOnTheScreen();
    expect(all.queryByRole("button", { name: /^Lightning Bolt/ })).toBeNull();

    await user.clear(search);
    await user.type(search, "zzz");
    expect(await all.findByText("No cards match this search.")).toBeOnTheScreen();
  });

  it("searches every card instead of yours, keeps what was typed, and adds a found card (tracer S1c)", async () => {
    const user = userEvent.setup();
    const [sol, bolt] = fixturePrintings;
    const nm = { finish: "nonfoil", condition: "NM", language: "en" } as const;
    await renderApp({
      at: "/",
      seed: async (vault) => {
        for (const printing of [sol!, bolt!])
          await vault.addCopy({ printingId: printing.id, attributes: nm });
      },
    });
    await user.type(await screen.findByLabelText("Search your cards"), "t:instant in:unfiled");
    expect(
      await screen.findByRole("button", { name: "Lightning Bolt, 1 copy, Unfiled" }),
    ).toBeOnTheScreen();
    expect(screen.queryByRole("button", { name: /Counterspell/ })).toBeNull();

    await user.press(screen.getByRole("button", { name: "Look in every card" }));
    const every = await screen.findByLabelText("Search every card");
    expect(every.props.value).toBe("t:instant in:unfiled");
    // Where a copy is means nothing for a card nobody owns.
    expect(await screen.findByText("Not understood, so left out: in:unfiled")).toBeOnTheScreen();
    expect(await screen.findByText("Counterspell")).toBeOnTheScreen();
    expect(screen.getByText("You own 1")).toBeOnTheScreen();
    expect(screen.queryByRole("button", { name: "Add Sol Ring (CMM) to Unfiled" })).toBeNull();
    expect(screen.queryByLabelText("Search your cards")).toBeNull();

    await user.clear(every);
    await user.type(every, "o:counter c:u");
    await user.press(
      await screen.findByRole("button", { name: "Add Counterspell (MH2) to Unfiled" }),
    );
    expect(await screen.findByText("You own 1")).toBeOnTheScreen();

    await user.press(screen.getByRole("button", { name: "Look in your cards" }));
    expect((await screen.findByLabelText("Search your cards")).props.value).toBe("o:counter c:u");
    expect(
      await screen.findByRole("button", { name: "Counterspell, 1 copy, Unfiled" }),
    ).toBeOnTheScreen();
    expect(screen.queryByRole("button", { name: /^Lightning Bolt/ })).toBeNull();
  });

  it("shows a card's history: when it came in and every place since (tracer H1)", async () => {
    const user = userEvent.setup();
    const nm = { finish: "nonfoil", condition: "NM", language: "en" } as const;
    await renderApp({
      at: "/",
      seed: async (vault) => {
        const copy = await vault.addCopy({ printingId: fixturePrintings[0]!.id, attributes: nm });
        const binderId = await vault.createBinder("Rares");
        const a = await vault.createDeck("Deck A", "commander");
        const b = await vault.createDeck("Deck B", "modern");
        const boxId = await vault.createBox("Bulk", []);
        await vault.moveCopy(copy, { kind: "binder", binderId, page: 1, row: 1, column: 1 });
        await vault.moveCopy(copy, { kind: "deck", deckId: a, part: "main" });
        await vault.moveCopy(copy, { kind: "deck", deckId: b, part: "main" });
        await vault.moveCopy(copy, { kind: "box", boxId, sectionId: null });
        // A deleted deck is still named in the story.
        await vault.deleteDeck(a);
      },
    });
    await user.press(await screen.findByRole("button", { name: "Sol Ring, 1 copy, Bulk" }));
    expect(screen.queryByText("Added, to Unfiled")).toBeNull();
    await user.press(await screen.findByRole("button", { name: "History of Sol Ring" }));

    expect(await screen.findByText("Added, to Unfiled")).toBeOnTheScreen();
    expect(
      screen.getByText("Moved from Unfiled to Rares, page 1, row 1, column 1"),
    ).toBeOnTheScreen();
    expect(
      screen.getByText("Moved from Rares, page 1, row 1, column 1 to Deck A"),
    ).toBeOnTheScreen();
    expect(screen.getByText("Moved from Deck A to Deck B")).toBeOnTheScreen();
    expect(screen.getByText("Moved from Deck B to Bulk")).toBeOnTheScreen();
    expect(screen.getAllByText("2026-11-30")).toHaveLength(5);

    await user.press(screen.getByRole("button", { name: "History of Sol Ring" }));
    expect(screen.queryByText("Added, to Unfiled")).toBeNull();
  });
});
