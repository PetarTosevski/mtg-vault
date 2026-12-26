import { countColours } from "@mtg/core";
import type { ColourGroup } from "@mtg/core";
import type { CardRules, PrintingId } from "@mtg/protocol";
import { useCardRules } from "../../use-card-rules.ts";
import { useVault } from "../../vault-context.tsx";

/** How many of the user's cards there are of each colour, and each printing's facts. */
export function useColours(): {
  counts: ReadonlyMap<ColourGroup, number>;
  rulesOf: (id: PrintingId) => CardRules | undefined;
} {
  const { vault } = useVault();
  const copies = vault.copies();
  const rules = useCardRules(copies.map((copy) => copy.printingId));
  const rulesOf = (id: PrintingId) => rules?.get(id);
  return { counts: countColours(copies.map((copy) => rulesOf(copy.printingId))), rulesOf };
}
