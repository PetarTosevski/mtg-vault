import type {
  CardCatalog,
  CatalogStatus,
  DeviceCopy,
  EventStore,
  RefusedChange,
  VaultDeps,
} from "@mtg/core";
import { randomUUID } from "expo-crypto";

/** What the composition root hands the app for one signed-in account. */
export interface AppServices {
  deps: VaultDeps;
  /** Calls `listener` when the collection changed elsewhere (another tab, another device). */
  onExternalChange: (listener: () => void) => () => void;
  /**
   * Calls `listener` with changes from this device the server refused
   * (tracer 5b): they are already gone from the log, and the app tells the
   * user. On the web only the tab that runs sync hears of them.
   */
  onRefused: (listener: (refused: readonly RefusedChange[]) => void) => () => void;
  /** This device's copy of the account: unsent changes, and erasing it when signing out. */
  device: DeviceCopy;
  /** Where the device's card list stands (empty until its first download). */
  catalogStatus: {
    current: () => CatalogStatus;
    onChange: (listener: (status: CatalogStatus) => void) => () => void;
  };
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
