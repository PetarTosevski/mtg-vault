import type { PrintingId } from "@mtg/protocol";
import { useEffect, useState } from "react";
import { useVault } from "./vault-context.tsx";

/** Display names for printings (looked up in the catalog; names are display only, rule 10). */
export function useCardNames(printingIds: readonly PrintingId[]): (id: PrintingId) => string {
  const { catalog } = useVault();
  const [names, setNames] = useState<ReadonlyMap<PrintingId, string>>(new Map());
  const wanted = [...new Set(printingIds)].sort().join(",");

  useEffect(() => {
    let live = true;
    const ids = wanted === "" ? [] : (wanted.split(",") as PrintingId[]);
    void Promise.all(
      ids.map(async (id) => [id, (await catalog.getPrinting(id))?.name] as const),
    ).then((found) => {
      if (!live) return;
      setNames(
        new Map(found.filter((entry): entry is readonly [PrintingId, string] => !!entry[1])),
      );
    });
    return () => {
      live = false;
    };
  }, [catalog, wanted]);

  return (id) => names.get(id) ?? "…";
}
