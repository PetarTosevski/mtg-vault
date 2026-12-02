import { Vault } from "@mtg/core";
import type { CardCatalog, VaultDeps } from "@mtg/core";
import { createContext, use, useCallback, useEffect, useState } from "react";
import type { ReactNode } from "react";

interface VaultContextValue {
  vault: Vault;
  catalog: CardCatalog;
  /** Bumped after every command so screens re-read projections. */
  version: number;
  /** Runs a command against the vault, then refreshes subscribers. */
  run: <T>(command: (vault: Vault) => Promise<T>) => Promise<T>;
}

const VaultContext = createContext<VaultContextValue | null>(null);

type OpenState =
  | { status: "opening" }
  | { status: "open"; vault: Vault; catalog: CardCatalog }
  | { status: "failed" };

/**
 * Opens the vault from `deps` (a promise, because storage opens asynchronously)
 * and shows `loading` until it is ready, or `failed` if storage could not open.
 */
export function VaultProvider({
  deps,
  loading,
  failed,
  children,
}: {
  deps: Promise<VaultDeps>;
  loading: ReactNode;
  failed: ReactNode;
  children: ReactNode;
}) {
  const [state, setState] = useState<OpenState>({ status: "opening" });
  const [version, setVersion] = useState(0);

  useEffect(() => {
    let live = true;
    deps
      .then(async (resolved) => ({ vault: await Vault.open(resolved), catalog: resolved.catalog }))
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
    };
  }, [deps]);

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

  if (state.status === "failed") return failed;
  if (state.status === "opening") return loading;
  return (
    <VaultContext value={{ vault: state.vault, catalog: state.catalog, version, run }}>
      {children}
    </VaultContext>
  );
}

export function useVault(): VaultContextValue {
  const value = use(VaultContext);
  if (!value) throw new Error("useVault() must be used inside <VaultProvider>");
  return value;
}
