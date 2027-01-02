import { combosPlayed } from "@mtg/core";
import type { Bracket, CardRules, OracleId } from "@mtg/protocol";
import { useEffect, useState } from "react";
import { useVault } from "../../vault-context.tsx";

/** One two-card combo a deck can play, in words. */
export interface ComboLine {
  /** Commander Spellbook's id of it. */
  readonly id: string;
  readonly names: readonly [string, string];
  /** What it produces: "Infinite colorless mana". */
  readonly results: readonly string[];
  /** The lowest bracket Commander Spellbook says it fits; missing when it gives none. */
  readonly bracket?: Bracket;
}

/** The cards' oracle ids, each once, in one string an effect can depend on. */
const idsOf = (cards: readonly (CardRules | undefined)[]) =>
  [...new Set(cards.flatMap((rules) => rules?.oracleId ?? []))].sort().join(",");

/**
 * The two-card combos among a deck's cards (tracer C1, decision mtg-i1y.111),
 * looked up again when a new card list arrives. Null while loading; "unknown"
 * while this device's card list does not say which cards combine. A combo
 * that needs a commander counts only when that card is one of `leaders`.
 */
export function useDeckCombos(
  played: readonly (CardRules | undefined)[],
  leaders: readonly (CardRules | undefined)[],
): readonly ComboLine[] | "unknown" | null {
  const { catalog, catalogStatus } = useVault();
  const [found, setFound] = useState<{
    list: string;
    combos: readonly ComboLine[] | "unknown";
  } | null>(null);
  const listVersion = catalogStatus.state === "ready" ? catalogStatus.version : "";
  const cards = idsOf(played);
  const leading = idsOf(leaders);

  useEffect(() => {
    let live = true;
    const listed = (ids: string) => (ids === "" ? [] : (ids.split(",") as OracleId[]));
    const nameOf = async (oracleId: OracleId) =>
      (await catalog.printingsOf(oracleId))[0]?.name ?? "A card not on this device";
    void catalog
      .combosAmong(listed(cards))
      .then(async (held) =>
        held === undefined
          ? ("unknown" as const)
          : Promise.all(
              combosPlayed(held, listed(leading)).map(
                async ({ id, cards: [a, b], results, bracket }): Promise<ComboLine> => ({
                  id,
                  names: [await nameOf(a), await nameOf(b)],
                  results,
                  ...(bracket === undefined ? {} : { bracket }),
                }),
              ),
            ),
      )
      .then((combos) => {
        if (live) setFound({ list: listVersion, combos });
      });
    return () => {
      live = false;
    };
  }, [catalog, listVersion, cards, leading]);

  // The last answer stays while the next is worked out, so the tile does not blank as cards change.
  return found?.list === listVersion ? found.combos : null;
}
