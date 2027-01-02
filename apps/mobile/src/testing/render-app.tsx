import { gameStore, memoryLocalStore } from "../game-store.ts";
import { jest } from "@jest/globals";
import { Vault } from "@mtg/core";
import type { VaultDeps } from "@mtg/core";
import {
  FixtureCatalog,
  InMemoryEventStore,
  ManualClock,
  MemoryPriceHistory,
  SequentialIds,
  fixturePrintings,
} from "@mtg/core/fakes";
import { screen } from "@testing-library/react-native";
import type { userEvent } from "@testing-library/react-native";
import type { ComponentType, ReactNode } from "react";
import { Dimensions, Text } from "react-native";
import { AccountContext, type Account } from "../account-context.tsx";
import { AddScreen } from "../screens/AddScreen.tsx";
import { CardsScreen } from "../screens/home/CardsScreen.tsx";
import { HomeScreen } from "../screens/home/HomeScreen.tsx";
import { ImportScreen } from "../screens/import/ImportScreen.tsx";
import { MeScreen } from "../screens/MeScreen.tsx";
import {
  BinderScreen,
  BindersScreen,
  BoxScreen,
  BuildScreen,
  DeckScreen,
  NewDeckScreen,
  NewPlaceScreen,
} from "../screens/PlacesScreens.tsx";
import { GoldfishScreen } from "../screens/goldfish/GoldfishScreen.tsx";
import { SharedDeckScreen, SpotlightScreen } from "../screens/shared/SharedDeckScreens.tsx";
import { SharedBinderScreen } from "../screens/shared/SharedBinderScreen.tsx";
import { ScanScreen } from "../screens/scan/ScanScreen.tsx";
import { WishlistScreen } from "../screens/wishlist/WishlistScreen.tsx";
import { ForSaleScreen, LentScreen, TradePileScreen } from "../screens/trade/MarkedScreens.tsx";
import { fetchDeck } from "../fetch-deck.ts";
import type { AppServices } from "../services.ts";
import { Shell } from "../shell/Shell.tsx";
import { VaultProvider } from "../vault-context.tsx";

/**
 * Loaded without its types: they redeclare Jest's matchers and hide Testing
 * Library's from every test file.
 */
const { renderRouter } = jest.requireActual<{
  renderRouter: (
    routes: Readonly<Record<string, ComponentType>>,
    options: {
      initialUrl: string;
      wrapper: (props: { children: ReactNode }) => ReactNode;
    },
  ) => Promise<unknown>;
}>("expo-router/testing-library");

/** The app's screens by address, as the files in `app/` have them. */
const routes = {
  _layout: Shell,
  index: HomeScreen,
  add: AddScreen,
  scan: ScanScreen,
  cards: CardsScreen,
  wishlist: WishlistScreen,
  "trade-pile": TradePileScreen,
  lent: LentScreen,
  "for-sale": ForSaleScreen,
  binders: BindersScreen,
  build: BuildScreen,
  me: MeScreen,
  import: ImportScreen,
  "new/deck": NewDeckScreen,
  "new/place": NewPlaceScreen,
  "deck/[id]": DeckScreen,
  "deck/[id]/goldfish": GoldfishScreen,
  "deck/[id]/spotlight": SpotlightScreen,
  "d/[id]": SharedDeckScreen,
  "b/[id]": SharedBinderScreen,
  "binder/[id]": BinderScreen,
  "box/[id]": BoxScreen,
};

export const testDeps = (): VaultDeps & { store: InMemoryEventStore } => ({
  store: new InMemoryEventStore(),
  catalog: new FixtureCatalog(fixturePrintings),
  clock: new ManualClock(),
  ids: new SequentialIds(),
});

export const testServices = (
  deps: VaultDeps,
  overrides: Partial<AppServices> = {},
): AppServices => ({
  deps,
  onExternalChange: () => () => undefined,
  onRefused: () => () => undefined,
  catalogStatus: {
    current: () => ({ state: "ready", version: "fixture" }) as const,
    onChange: () => () => undefined,
  },
  device: { pendingChanges: () => Promise.resolve(0), erase: () => Promise.resolve() },
  loadDeck: (source) =>
    source.from === "site"
      ? fetchDeck(source.address)
      : Promise.reject(new Error("no server in this test")),
  loadPrecons: () => Promise.reject(new Error("no server in this test")),
  loadShared: {
    deck: () => Promise.reject(new Error("no server in this test")),
    binder: () => Promise.reject(new Error("no server in this test")),
  },
  games: gameStore(memoryLocalStore()),
  prices: new MemoryPriceHistory(),
  close: () => {},
  ...overrides,
});

/**
 * Renders the whole app at an address, over a collection `seed` fills through
 * the real domain first. Wide by default, where the sidebar leads to every
 * place from every screen.
 */
export async function renderApp({
  at = "/add",
  seed,
  deps = testDeps(),
  services = Promise.resolve(testServices(deps)),
  account = {
    username: "tester",
    setUsername: () => Promise.resolve(),
    pendingChanges: () => Promise.resolve(0),
    signOut: () => Promise.resolve(),
  },
  width = 1200,
  fakeTimers = false,
}: {
  at?: string;
  seed?: (vault: Vault) => Promise<void>;
  deps?: VaultDeps;
  services?: Promise<AppServices>;
  account?: Account;
  width?: number;
  fakeTimers?: boolean;
} = {}): Promise<VaultDeps> {
  if (seed) await seed(await Vault.open({ ...deps, ids: new SequentialIds(500) }));
  Dimensions.set({ window: { width, height: 844, scale: 1, fontScale: 1 } });
  await renderRouter(routes, {
    initialUrl: at,
    wrapper: ({ children }: { children: ReactNode }) => (
      <AccountContext value={account}>
        <VaultProvider
          services={services}
          loading={<Text>Loading</Text>}
          failed={<Text accessibilityRole="alert">Could not open</Text>}
        >
          {children}
        </VaultProvider>
      </AccountContext>
    ),
  });
  // The router's renderer turns fake timers on; most tests run in real time.
  if (!fakeTimers) jest.useRealTimers();
  return deps;
}

/** Follows a link of the app, by its name. */
export async function go(user: ReturnType<typeof userEvent.setup>, name: string): Promise<void> {
  await user.press(await screen.findByRole("link", { name }));
}

/**
 * Opens a deck from the vault on its decklist. A deck that is not full yet
 * opens in the builder (tracer G2), where its cards are strips.
 */
export async function openDeck(
  user: ReturnType<typeof userEvent.setup>,
  name: string,
): Promise<void> {
  await go(user, `Open deck ${name}`);
  await user.press(await screen.findByRole("button", { name: "Show the decklist" }));
}
