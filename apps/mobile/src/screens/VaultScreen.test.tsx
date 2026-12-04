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
import { act, render, screen, userEvent } from "@testing-library/react-native";
import { Text } from "react-native";
import { SafeAreaProvider } from "react-native-safe-area-context";
import { AccountContext, type Account } from "../account-context.tsx";
import type { AppServices } from "../services.ts";
import { VaultProvider } from "../vault-context.tsx";
import { VaultScreen } from "./VaultScreen.tsx";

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

  it("shows the failure state when storage cannot open", async () => {
    const consoleError = jest.spyOn(console, "error").mockImplementation(() => undefined);
    await renderScreen(deps(), Promise.reject(new Error("no OPFS")));
    expect(await screen.findByRole("alert")).toBeOnTheScreen();
    expect(consoleError).toHaveBeenCalled();
    consoleError.mockRestore();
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
});
