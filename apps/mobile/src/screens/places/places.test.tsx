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
import { render, screen, userEvent, within } from "@testing-library/react-native";
import { SafeAreaProvider } from "react-native-safe-area-context";
import { AccountContext } from "../../account-context.tsx";
import { VaultProvider } from "../../vault-context.tsx";
import { VaultScreen } from "../VaultScreen.tsx";
import { Text } from "react-native";

const readyCatalog = {
  current: () => ({ state: "ready", version: "fixture" }) as const,
  onChange: () => () => undefined,
};

const sol = fixturePrintings[0]!;
const nm = { finish: "nonfoil", condition: "NM", language: "en" } as const;

async function renderWithCards(count: number) {
  const store = new InMemoryEventStore();
  const deps: VaultDeps = {
    store,
    catalog: new FixtureCatalog(fixturePrintings),
    clock: new ManualClock(),
    ids: new SequentialIds(),
  };
  // Cards already in Unfiled, added through the real domain.
  const seed = await Vault.open({ ...deps, ids: new SequentialIds(500) });
  for (let n = 0; n < count; n++) await seed.addCopy({ printingId: sol.id, attributes: nm });
  await render(
    <SafeAreaProvider
      initialMetrics={{
        frame: { x: 0, y: 0, width: 390, height: 844 },
        insets: { top: 0, left: 0, right: 0, bottom: 0 },
      }}
    >
      <AccountContext
        value={{
          pendingChanges: () => Promise.resolve(0),
          signOut: jest.fn(() => Promise.resolve()),
        }}
      >
        <VaultProvider
          services={Promise.resolve({
            deps,
            onExternalChange: () => () => undefined,
            onRefused: () => () => undefined,
            catalogStatus: readyCatalog,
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
  return store;
}

async function createBinder(user: ReturnType<typeof userEvent.setup>, name: string) {
  await user.press(await screen.findByRole("button", { name: "New binder or box" }));
  await user.type(await screen.findByLabelText("Name"), name);
  await user.press(screen.getByRole("button", { name: "Create" }));
  await screen.findByRole("button", { name: `Open binder ${name}` });
}

describe("binders, boxes and moving cards", () => {
  it("creates a binder and moves a card from Unfiled into a pocket", async () => {
    const user = userEvent.setup();
    const store = await renderWithCards(1);
    await createBinder(user, "Rares");
    await user.press(await screen.findByRole("button", { name: "Open Sol Ring in Unfiled" }));
    await user.press(await screen.findByRole("button", { name: "Page 1, row 2, column 3: empty" }));

    expect(await screen.findByLabelText("Unfiled: 0 cards")).toBeOnTheScreen();
    await user.press(screen.getByRole("button", { name: "Open binder Rares" }));
    expect(
      await screen.findByRole("button", { name: "Page 1, row 2, column 3: Sol Ring" }),
    ).toBeOnTheScreen();
    expect((await store.readAll()).map((e) => e.type)).toContain("copy.moved");
  });

  it("offers a swap for a taken pocket, and the two cards trade places", async () => {
    const user = userEvent.setup();
    const store = await renderWithCards(2);
    await createBinder(user, "Rares");
    const [first] = await screen.findAllByRole("button", { name: "Open Sol Ring in Unfiled" });
    await user.press(first!);
    await user.press(await screen.findByRole("button", { name: "Page 1, row 1, column 1: empty" }));
    expect(await screen.findByLabelText("Unfiled: 1 card")).toBeOnTheScreen();

    await user.press(await screen.findByRole("button", { name: "Open Sol Ring in Unfiled" }));
    await user.press(
      await screen.findByRole("button", { name: "Page 1, row 1, column 1: Sol Ring" }),
    );
    expect(await screen.findByText("Swap with Sol Ring?")).toBeOnTheScreen();
    await user.press(screen.getByRole("button", { name: "Swap" }));

    expect(await screen.findByLabelText("Unfiled: 1 card")).toBeOnTheScreen();
    const types = (await store.readAll()).map((e) => e.type);
    expect(types.filter((t) => t === "copies.swapped")).toHaveLength(1);
  });

  it("creates a box with the colour sections and files a card into one", async () => {
    const user = userEvent.setup();
    await renderWithCards(1);
    await user.press(await screen.findByRole("button", { name: "New binder or box" }));
    await user.press(screen.getByRole("button", { name: "Box" }));
    await user.type(screen.getByLabelText("Name"), "Bulk");
    expect(
      screen.getByText("White, Blue, Black, Red, Green, Colourless, Multicolour"),
    ).toBeOnTheScreen();
    await user.press(screen.getByRole("button", { name: "Create" }));

    await user.press(await screen.findByRole("button", { name: "Open Sol Ring in Unfiled" }));
    await user.press(await screen.findByRole("button", { name: "Bulk" }));
    await user.press(await screen.findByRole("button", { name: "Into Bulk, Blue" }));

    await user.press(await screen.findByRole("button", { name: "Open box Bulk" }));
    const blue = await screen.findByText("Blue · 1");
    expect(blue).toBeOnTheScreen();
    expect(screen.getByRole("button", { name: "Open Sol Ring in Bulk, Blue" })).toBeOnTheScreen();
    expect(within(screen.getByLabelText("Unfiled: 0 cards")).getByText("0")).toBeOnTheScreen();
  });
});

describe("taking out a card added by mistake (tracer 7a)", () => {
  it("asks first, takes the card out of Unfiled, and Undo puts it back", async () => {
    const user = userEvent.setup();
    const store = await renderWithCards(1);
    await user.press(await screen.findByRole("button", { name: "Open Sol Ring in Unfiled" }));
    await user.press(await screen.findByRole("button", { name: "Sol Ring was added by mistake" }));
    expect(await screen.findByText("Take Sol Ring out?")).toBeOnTheScreen();
    // Back changes nothing.
    await user.press(screen.getByRole("button", { name: "Back" }));
    await user.press(await screen.findByRole("button", { name: "Sol Ring was added by mistake" }));
    await user.press(await screen.findByRole("button", { name: "Take out Sol Ring" }));

    expect(await screen.findByLabelText("Unfiled: 0 cards")).toBeOnTheScreen();
    expect(screen.getByRole("status")).toHaveTextContent("Sol Ring taken out (added by mistake).");
    await user.press(
      screen.getByRole("button", { name: "Undo: Sol Ring taken out (added by mistake)." }),
    );
    expect(await screen.findByLabelText("Unfiled: 1 card")).toBeOnTheScreen();
    expect(screen.queryByRole("status")).toBeNull();
    expect((await store.readAll()).map((e) => e.type).slice(-2)).toEqual([
      "copy.removed",
      "copy.restored",
    ]);
  });

  it("takes a card out of its pocket, which stays empty", async () => {
    const user = userEvent.setup();
    await renderWithCards(1);
    await createBinder(user, "Rares");
    await user.press(await screen.findByRole("button", { name: "Open Sol Ring in Unfiled" }));
    await user.press(await screen.findByRole("button", { name: "Page 1, row 1, column 2: empty" }));
    await user.press(await screen.findByRole("button", { name: "Open binder Rares" }));
    await user.press(
      await screen.findByRole("button", { name: "Page 1, row 1, column 2: Sol Ring" }),
    );
    await user.press(await screen.findByRole("button", { name: "Sol Ring was added by mistake" }));
    expect(await screen.findByText(/Its pocket stays empty/)).toBeOnTheScreen();
    await user.press(screen.getByRole("button", { name: "Take out Sol Ring" }));

    expect(
      await screen.findByRole("button", { name: "Page 1, row 1, column 2: empty" }),
    ).toBeOnTheScreen();
    expect(screen.getByLabelText("Unfiled: 0 cards")).toBeOnTheScreen();
  });

  it("dismisses the notice without undoing", async () => {
    const user = userEvent.setup();
    await renderWithCards(1);
    await user.press(await screen.findByRole("button", { name: "Open Sol Ring in Unfiled" }));
    await user.press(await screen.findByRole("button", { name: "Sol Ring was added by mistake" }));
    await user.press(await screen.findByRole("button", { name: "Take out Sol Ring" }));
    await user.press(await screen.findByRole("button", { name: "Dismiss the notice" }));
    expect(screen.queryByRole("status")).toBeNull();
    expect(screen.getByLabelText("Unfiled: 0 cards")).toBeOnTheScreen();
  });
});
