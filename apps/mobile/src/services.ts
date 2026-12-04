import type { DeviceCopy, EventStore, VaultDeps } from "@mtg/core";
import { FixtureCatalog, fixturePrintings } from "@mtg/core/fakes";
import { randomUUID } from "expo-crypto";

/** What the composition root hands the app for one signed-in account. */
export interface AppServices {
  deps: VaultDeps;
  /** Calls `listener` when the collection changed elsewhere (another tab, another device). */
  onExternalChange: (listener: () => void) => () => void;
  /** This device's copy of the account: unsent changes, and erasing it when signing out. */
  device: DeviceCopy;
  /** Stops syncing (the account was left: sign-out or another account). */
  close: () => void;
}

/** Everything but the store is the same on every platform. */
export function vaultDeps(store: EventStore): VaultDeps {
  return {
    store,
    // The catalog is still the fixture set; the Scryfall catalog comes with its own slice.
    catalog: new FixtureCatalog(fixturePrintings),
    clock: { now: () => new Date().toISOString() },
    ids: { next: () => randomUUID() },
  };
}
