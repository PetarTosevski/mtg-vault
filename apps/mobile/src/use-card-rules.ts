import type { CardRules, PrintingId } from "@mtg/protocol";
import { useEffect, useState } from "react";
import { useVault } from "./vault-context.tsx";

/**
 * Deck-building facts for printings, looked up again when a new card list
 * arrives. Null until the first lookup of a card list is back; a printing
 * missing from the map has no facts on this device yet (an older card list).
 * When the printings change, the last answer stays until the new one is back,
 * so the screen does not blank for a moment.
 */
export function useCardRules(
  printingIds: readonly PrintingId[],
): ReadonlyMap<PrintingId, CardRules> | null {
  const { catalog, catalogStatus } = useVault();
  const [found, setFound] = useState<{
    list: string;
    rules: ReadonlyMap<PrintingId, CardRules>;
  } | null>(null);
  const listVersion = catalogStatus.state === "ready" ? catalogStatus.version : "";
  const wanted = [...new Set(printingIds)].sort().join(",");

  useEffect(() => {
    let live = true;
    const ids = wanted === "" ? [] : (wanted.split(",") as PrintingId[]);
    void Promise.all(ids.map(async (id) => [id, await catalog.rulesOf(id)] as const)).then(
      (pairs) => {
        if (!live) return;
        const rules = new Map(
          pairs.filter((pair): pair is readonly [PrintingId, CardRules] => !!pair[1]),
        );
        setFound({ list: listVersion, rules });
      },
    );
    return () => {
      live = false;
    };
  }, [catalog, listVersion, wanted]);

  return found?.list === listVersion ? found.rules : null;
}
