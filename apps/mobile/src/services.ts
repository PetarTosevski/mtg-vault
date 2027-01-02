import type {
  CardCatalog,
  CatalogStatus,
  DeviceCopy,
  EventStore,
  PriceHistory,
  RefusedChange,
  VaultDeps,
} from "@mtg/core";
import { randomUUID } from "expo-crypto";
import type { GameStore } from "./game-store.ts";
import type { LoadDeck, LoadPrecons, LoadShared } from "./load-deck.ts";

/** What the composition root hands the app for one signed-in account. */
export interface AppServices {
  deps: VaultDeps;
  /** Calls `listener` when the collection changed elsewhere (another tab, another device). */
  onExternalChange: (listener: () => void) => () => void;
  /**
   * Calls `listener` with changes from this device the server refused
   * (tracer 5b): they are already gone from the log, and the app tells the
   * user, on the web in every open tab.
   */
  onRefused: (listener: (refused: readonly RefusedChange[]) => void) => () => void;
  /** This device's copy of the account: unsent changes, and erasing it when signing out. */
  device: DeviceCopy;
  /** Where the device's card list stands (empty until its first download). */
  catalogStatus: {
    current: () => CatalogStatus;
    onChange: (listener: (status: CatalogStatus) => void) => () => void;
  };
  /** Loads a deck from its link on another site (tracers I3, I4). */
  loadDeck: LoadDeck;
  /** Loads the preconstructed products there are (decision mtg-i1y.116). */
  loadPrecons: LoadPrecons;
  /** Loads a deck its owner made public, by its id (decision mtg-i1y.119). */
  loadShared: LoadShared;
  /** The goldfish games kept on this device (decision mtg-i1y.117). */
  games: GameStore;
  /** A card's recorded prices, read from the server when asked (tracer PH1). */
  prices: PriceHistory;
  /** Stops syncing (the account was left: sign-out or another account). */
  close: () => void;
}

/** A set of listeners: `add` returns the unsubscribe function. */
export function listeners<T extends unknown[]>() {
  const all = new Set<(...args: T) => void>();
  return {
    add: (listener: (...args: T) => void): (() => void) => {
      all.add(listener);
      return () => all.delete(listener);
    },
    call: (...args: T): void => {
      for (const listener of all) listener(...args);
    },
  };
}

/** Everything but the store and the card list's cache is the same on every platform. */
export function vaultDeps(store: EventStore, catalog: CardCatalog): VaultDeps {
  return {
    store,
    catalog,
    clock: { now: () => new Date().toISOString() },
    ids: { next: () => randomUUID() },
  };
}
