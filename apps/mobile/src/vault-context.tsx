import { Vault } from "@mtg/core";
import type { CardCatalog, CatalogStatus, RefusedChange } from "@mtg/core";
import { createContext, use, useCallback, useEffect, useState } from "react";
import type { ReactNode } from "react";
import type { AppServices } from "./services.ts";

interface VaultContextValue {
  vault: Vault;
  catalog: CardCatalog;
  /** Bumped after every command and outside change so screens re-read projections. */
  version: number;
  /** Runs a command against the vault, then refreshes subscribers. */
  run: <T>(command: (vault: Vault) => Promise<T>) => Promise<T>;
  /** Changes from this device the server refused and undid, until the user dismisses them (tracer 5b). */
  refused: readonly RefusedChange[];
  dismissRefused: () => void;
  /** Where the card list stands: searches find nothing until it is downloaded. */
  catalogStatus: CatalogStatus;
}

const VaultContext = createContext<VaultContextValue | null>(null);

type OpenState =
  | { status: "opening" }
  | { status: "open"; vault: Vault; catalog: CardCatalog }
  | { status: "failed" };

/**
 * Opens the vault from `services` (a promise, because storage opens
 * asynchronously) and shows `loading` until it is ready, or `failed` if storage
 * could not open. Refreshes when the collection changes elsewhere (another tab).
 */
export function VaultProvider({
  services,
  loading,
  failed,
  children,
}: {
  services: Promise<AppServices>;
  loading: ReactNode;
  failed: ReactNode;
  children: ReactNode;
}) {
  const [state, setState] = useState<OpenState>({ status: "opening" });
  const [version, setVersion] = useState(0);
  const [refused, setRefused] = useState<readonly RefusedChange[]>([]);
  const [catalogStatus, setCatalogStatus] = useState<CatalogStatus>({ state: "empty" });

  useEffect(() => {
    let live = true;
    let unsubscribe = () => {};
    services
      .then(async ({ deps, onExternalChange, onRefused, catalogStatus: cards }) => {
        const vault = await Vault.open(deps);
        if (live) setCatalogStatus(cards.current());
        const stopStatus = cards.onChange((status) => {
          if (live) setCatalogStatus(status);
        });
        const stopRefused = onRefused((more) => {
          if (live) setRefused((shown) => [...shown, ...more]);
        });
        const stopChanges = onExternalChange(() => {
          vault.refresh().then(
            () => {
              if (live) setVersion((v) => v + 1);
            },
            (error: unknown) => console.error(error),
          );
        });
        unsubscribe = () => {
          stopChanges();
          stopRefused();
          stopStatus();
        };
        return { vault, catalog: deps.catalog };
      })
      .then(
        (opened) => {
          if (live) setState({ status: "open", ...opened });
        },
        (error: unknown) => {
          // Not swallowed: the error still reaches the console for diagnosis.
          console.error(error);
          if (live) setState({ status: "failed" });
        },
      );
    return () => {
      live = false;
      unsubscribe();
    };
  }, [services]);

  const vault = state.status === "open" ? state.vault : null;

  const run = useCallback(
    async <T,>(command: (vault: Vault) => Promise<T>): Promise<T> => {
      if (!vault) throw new Error("run() called before the vault opened");
      try {
        return await command(vault);
      } finally {
        setVersion((v) => v + 1);
      }
    },
    [vault],
  );
  const dismissRefused = useCallback(() => setRefused([]), []);

  if (state.status === "failed") return failed;
  if (state.status === "opening") return loading;
  return (
    <VaultContext
      value={{
        vault: state.vault,
        catalog: state.catalog,
        version,
        run,
        refused,
        dismissRefused,
        catalogStatus,
      }}
    >
      {children}
    </VaultContext>
  );
}

export function useVault(): VaultContextValue {
  const value = use(VaultContext);
  if (!value) throw new Error("useVault() must be used inside <VaultProvider>");
  return value;
}
