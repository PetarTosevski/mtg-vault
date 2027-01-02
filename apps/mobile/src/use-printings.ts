import type { CardCatalog, CardPrintings } from "@mtg/core";
import type { OracleId, PrintingId } from "@mtg/protocol";
import { useEffect, useState } from "react";
import { useVault } from "./vault-context.tsx";

/**
 * Looks each key up in the card list, again when a new card list arrives.
 * Null until the first lookup of a card list is back; a key missing from the
 * map is unknown to this device's card list. When the keys change (a card was
 * added or moved), the last answer stays until the new one is back, so the
 * screen does not blank for a moment: the new key is only missing meanwhile.
 * `lookup` must be a stable (module-level) function.
 */
function useCatalogLookup<K extends string, V>(
  keys: readonly K[],
  lookup: (catalog: CardCatalog, key: K) => Promise<V | undefined>,
): ReadonlyMap<K, V> | null {
  const { catalog, catalogStatus } = useVault();
  const [found, setFound] = useState<{ list: string; values: ReadonlyMap<K, V> } | null>(null);
  const listVersion = catalogStatus.state === "ready" ? catalogStatus.version : "";
  const wanted = [...new Set(keys)].sort().join(",");

  useEffect(() => {
    let live = true;
    const ids = wanted === "" ? [] : (wanted.split(",") as K[]);
    void Promise.all(ids.map(async (id) => ({ id, value: await lookup(catalog, id) }))).then(
      (pairs) => {
        if (!live) return;
        const values = new Map<K, V>();
        for (const { id, value } of pairs) if (value !== undefined) values.set(id, value);
        setFound({ list: listVersion, values });
      },
    );
    return () => {
      live = false;
    };
  }, [catalog, listVersion, wanted, lookup]);

  return found?.list === listVersion ? found.values : null;
}

const printing = (catalog: CardCatalog, id: PrintingId) => catalog.getPrinting(id);

/** Printings by id (for their card's oracle id); null while loading. */
export function usePrintings(ids: readonly PrintingId[]) {
  return useCatalogLookup(ids, printing);
}

const text = (catalog: CardCatalog, id: PrintingId) => catalog.textOf(id);

/** What a search asks about each printing's card; null while loading. */
export function useCardTexts(ids: readonly PrintingId[]) {
  return useCatalogLookup(ids, text);
}

const newest = async (catalog: CardCatalog, id: OracleId) => (await catalog.printingsOf(id))[0];

/** A printing for each card (its newest), to show a card nobody owns; null while loading. */
export function useCards(ids: readonly OracleId[]) {
  return useCatalogLookup(ids, newest);
}

/** Every printing of a card and its usual one; undefined for an unknown card. */
export const everyPrinting = async (
  catalog: CardCatalog,
  id: OracleId,
): Promise<CardPrintings | undefined> => {
  const all = await catalog.printingsOf(id);
  const [newestOne] = all;
  if (!newestOne) return undefined;
  // Found by name, a card comes as the printing the card list shows by default.
  const usual = await catalog.findByName(newestOne.name);
  return { all, usual: usual?.oracleId === id ? usual : newestOne };
};

/** Every printing of each card and its usual one, to work out what a wish is for; null while loading. */
export function useCardPrintings(ids: readonly OracleId[]) {
  return useCatalogLookup(ids, everyPrinting);
}
