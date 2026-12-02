import { describe, expect, it, jest } from "@jest/globals";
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

async function renderScreen(d = deps(), opening: Promise<VaultDeps> = Promise.resolve(d)) {
  await render(
    <SafeAreaProvider
      initialMetrics={{
        frame: { x: 0, y: 0, width: 390, height: 844 },
        insets: { top: 0, left: 0, right: 0, bottom: 0 },
      }}
    >
      <VaultProvider
        deps={opening}
        loading={<Text>Loading</Text>}
        failed={<Text accessibilityRole="alert">Could not open</Text>}
      >
        <VaultScreen />
      </VaultProvider>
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

  it("shows an empty state when nothing matches", async () => {
    const user = userEvent.setup();
    await renderScreen();
    await user.type(await screen.findByLabelText("Search cards"), "zzz");
    expect(await screen.findByText("No cards match “zzz”.")).toBeOnTheScreen();
  });
});
