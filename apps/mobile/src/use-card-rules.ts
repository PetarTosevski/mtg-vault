import type { CardCatalog } from "@mtg/core";
import type { CardRules, CardText, PrintingId } from "@mtg/protocol";
import { useEffect, useState } from "react";
import { useVault } from "./vault-context.tsx";

/**
 * Facts for printings, looked up again when a new card list
 * arrives. Null until the first lookup of a card list is back; a printing
 * missing from the map has no facts on this device yet (an older card list).
 * When the printings change, the last answer stays until the new one is back,
 * so the screen does not blank for a moment.
 */
function useFacts<T>(
  printingIds: readonly PrintingId[],
  factsOf: (catalog: CardCatalog, id: PrintingId) => Promise<T | undefined>,
): ReadonlyMap<PrintingId, T> | null {
  const { catalog, catalogStatus } = useVault();
  const [found, setFound] = useState<{
    list: string;
    facts: ReadonlyMap<PrintingId, T>;
  } | null>(null);
  const listVersion = catalogStatus.state === "ready" ? catalogStatus.version : "";
  const wanted = [...new Set(printingIds)].sort().join(",");

  useEffect(() => {
    let live = true;
    const ids = wanted === "" ? [] : (wanted.split(",") as PrintingId[]);
    void Promise.all(ids.map(async (id) => [id, await factsOf(catalog, id)] as const)).then(
      (pairs) => {
        if (!live) return;
        const facts = new Map<PrintingId, T>();
        for (const [id, known] of pairs) if (known !== undefined) facts.set(id, known);
        setFound({ list: listVersion, facts });
      },
    );
    return () => {
      live = false;
    };
  }, [catalog, factsOf, listVersion, wanted]);

  return found?.list === listVersion ? found.facts : null;
}

const rulesOf = (catalog: CardCatalog, id: PrintingId) => catalog.rulesOf(id);
const textOf = (catalog: CardCatalog, id: PrintingId) => catalog.textOf(id);

/** Deck-building facts for printings. */
export const useCardRules = (
  printingIds: readonly PrintingId[],
): ReadonlyMap<PrintingId, CardRules> | null => useFacts(printingIds, rulesOf);

/** Costs, colours and rules text for printings. */
export const useCardTexts = (
  printingIds: readonly PrintingId[],
): ReadonlyMap<PrintingId, CardText> | null => useFacts(printingIds, textOf);
