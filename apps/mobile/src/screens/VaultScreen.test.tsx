import { describe, expect, it, jest } from "@jest/globals";
import { SyncedCatalog, Vault } from "@mtg/core";
import type { RefusedChange, VaultDeps } from "@mtg/core";
import { EventId } from "@mtg/protocol";
import {
  FakeCatalogServer,
  FixtureCatalog,
  InMemoryCatalogCache,
  InMemoryEventStore,
  catalogFileOf,
  ManualClock,
  SequentialIds,
  fixturePrintings,
} from "@mtg/core/fakes";
import { act, render, screen, userEvent } from "@testing-library/react-native";
import { Text } from "react-native";
import { SafeAreaProvider } from "react-native-safe-area-context";
import { AccountContext, type Account } from "../account-context.tsx";
import type { AppServices } from "../services.ts";
import { OPEN_TIMEOUT_MS, VaultProvider } from "../vault-context.tsx";
import { VaultScreen } from "./VaultScreen.tsx";

// The device's region picks the price source; tests choose it.
let mockRegion: string | null = "US";
jest.mock("../region", () => ({ deviceRegion: () => mockRegion }));

const readyCatalog = {
  current: () => ({ state: "ready", version: "fixture" }) as const,
  onChange: () => () => undefined,
};

function deps(): VaultDeps {
  return {
    store: new InMemoryEventStore(),
    catalog: new FixtureCatalog(fixturePrintings),
    clock: new ManualClock(),
    ids: new SequentialIds(),
  };
}

const services = (d: VaultDeps): Promise<AppServices> =>
  Promise.resolve({
    deps: d,
    onExternalChange: () => () => undefined,
    onRefused: () => () => undefined,
    catalogStatus: readyCatalog,
    device: noDevice,
    close: () => {},
  });

const noDevice = { pendingChanges: () => Promise.resolve(0), erase: () => Promise.resolve() };

const fakeAccount = (pending = 0) => ({
  pendingChanges: jest.fn(() => Promise.resolve(pending)),
  signOut: jest.fn(() => Promise.resolve()),
});

async function renderScreen(
  d = deps(),
  opening: Promise<AppServices> = services(d),
  account: Account = fakeAccount(),
) {
  await render(
    <SafeAreaProvider
      initialMetrics={{
        frame: { x: 0, y: 0, width: 390, height: 844 },
        insets: { top: 0, left: 0, right: 0, bottom: 0 },
      }}
    >
      <AccountContext value={account}>
        <VaultProvider
          services={opening}
          loading={<Text>Loading</Text>}
          failed={<Text accessibilityRole="alert">Could not open</Text>}
        >
          <VaultScreen />
        </VaultProvider>
      </AccountContext>
    </SafeAreaProvider>,
  );
  return d;
}

describe("VaultScreen", () => {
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
    jest.useFakeTimers();
    const consoleError = jest.spyOn(console, "error").mockImplementation(() => undefined);
    try {
      await renderScreen(deps(), new Promise<never>(() => {}));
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
      Promise.resolve({
        deps: d,
        onExternalChange: (listener: () => void) => {
          changed = listener;
          return () => undefined;
        },
        onRefused: () => () => undefined,
        catalogStatus: readyCatalog,
        device: noDevice,
        close: () => {},
      }),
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
    await renderScreen(deps(), undefined, account);
    await user.press(await screen.findByRole("button", { name: "Sign out" }));
    expect(account.signOut).toHaveBeenCalledTimes(1);
  });

  it("warns before signing out with unsent changes, and can stay signed in", async () => {
    const user = userEvent.setup();
    const account = fakeAccount(2);
    await renderScreen(deps(), undefined, account);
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
      Promise.resolve({
        deps: d,
        onExternalChange: () => () => undefined,
        catalogStatus: readyCatalog,
        onRefused: (listener: (refused: readonly RefusedChange[]) => void) => {
          refuse = listener;
          return () => undefined;
        },
        device: noDevice,
        close: () => {},
      }),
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
    expect(list).toHaveTextContent(/M10 · #146 · 2009\$0\.95/);
    expect(list).toHaveTextContent(/LEA · #161 · 1993 · default\$1200\.00/);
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
      Promise.resolve({
        deps: d,
        onExternalChange: () => () => undefined,
        onRefused: () => () => undefined,
        catalogStatus: { current: () => catalog.status, onChange: (l) => catalog.onStatus(l) },
        device: noDevice,
        close: () => {},
      }),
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
});
