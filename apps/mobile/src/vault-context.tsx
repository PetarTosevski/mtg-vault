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

export function VaultProvider({
  deps,
  loading,
  children,
}: {
  deps: VaultDeps;
  loading: ReactNode;
  children: ReactNode;
}) {
  const [vault, setVault] = useState<Vault | null>(null);
  const [version, setVersion] = useState(0);

  useEffect(() => {
    let live = true;
    void Vault.open(deps).then((opened) => {
      if (live) setVault(opened);
    });
    return () => {
      live = false;
    };
  }, [deps]);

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

  if (!vault) return loading;
  return (
    <VaultContext value={{ vault, catalog: deps.catalog, version, run }}>{children}</VaultContext>
  );
}

export function useVault(): VaultContextValue {
  const value = use(VaultContext);
  if (!value) throw new Error("useVault() must be used inside <VaultProvider>");
  return value;
}
