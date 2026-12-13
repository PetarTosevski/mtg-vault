import type { CardRules, PrintingId } from "@mtg/protocol";
import { useEffect, useState } from "react";
import { useVault } from "./vault-context.tsx";

/**
 * Deck-building facts for printings, looked up again when a new card list
 * arrives. Null while loading; a printing missing from the map has no facts
 * on this device yet (an older card list).
 */
export function useCardRules(
  printingIds: readonly PrintingId[],
): ReadonlyMap<PrintingId, CardRules> | null {
  const { catalog, catalogStatus } = useVault();
  const [found, setFound] = useState<{
    key: string;
    rules: ReadonlyMap<PrintingId, CardRules>;
  } | null>(null);
  const listVersion = catalogStatus.state === "ready" ? catalogStatus.version : "";
  const wanted = [...new Set(printingIds)].sort().join(",");
  const key = `${listVersion}|${wanted}`;

  useEffect(() => {
    let live = true;
    const ids = wanted === "" ? [] : (wanted.split(",") as PrintingId[]);
    void Promise.all(ids.map(async (id) => [id, await catalog.rulesOf(id)] as const)).then(
      (pairs) => {
        if (!live) return;
        const rules = new Map(
          pairs.filter((pair): pair is readonly [PrintingId, CardRules] => !!pair[1]),
        );
        setFound({ key, rules });
      },
    );
    return () => {
      live = false;
    };
  }, [catalog, key, wanted]);

  return found?.key === key ? found.rules : null;
}
