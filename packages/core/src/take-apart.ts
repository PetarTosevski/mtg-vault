import { BINDER_COLUMNS, BINDER_ROWS } from "@mtg/protocol";
import type { BinderId, BinderPocket, CopyId, Location } from "@mtg/protocol";
import { isFree, pocketKey } from "./collection.ts";
import type { CollectionState, CopyState } from "./collection.ts";

/*
 * Taking a deck apart (tracer 8e, decision mtg-i1y.84): where each of its
 * copies goes. Back to the binder pocket or box it came from; when that is not
 * simply possible the user is asked, and until they answer it is Unfiled.
 */

/** The user's answer for a copy that has a question: the other place offered, or Unfiled. */
export type Answer = "offered" | "unfiled";

/** What to do with a deck's copies: everything to Unfiled, or each back, with the answers given. */
export type TakeApartChoice =
  | { readonly all: "unfiled" }
  | { readonly all: "back"; readonly answers: ReadonlyMap<CopyId, Answer> };

export const ALL_BACK: TakeApartChoice & { readonly all: "back" } = {
  all: "back",
  answers: new Map(),
};

export interface Return {
  readonly copy: CopyState;
  readonly to: Location;
  /**
   * Why the user is asked: the copy's old pocket was filled meanwhile (another
   * pocket of that binder is `offered`), or it came from another deck (that
   * deck's sideboard or extras are). Null when there is nothing to ask.
   */
  readonly question: {
    readonly kind: "pocket-taken" | "other-deck";
    readonly cameFrom: Location;
    readonly offered: Location;
  } | null;
}

const UNFILED: Location = { kind: "unfiled" };

/** A pocket's place in its binder, counted from 0 at page 1, and back. */
const PER_PAGE = BINDER_ROWS * BINDER_COLUMNS;
const indexOf = (pocket: Pick<BinderPocket, "page" | "row" | "column">) =>
  (pocket.page - 1) * PER_PAGE + (pocket.row - 1) * BINDER_COLUMNS + (pocket.column - 1);
const pocketAt = (binderId: BinderId, index: number): BinderPocket => ({
  kind: "binder",
  binderId,
  page: Math.floor(index / PER_PAGE) + 1,
  row: Math.floor((index % PER_PAGE) / BINDER_COLUMNS) + 1,
  column: (index % BINDER_COLUMNS) + 1,
});

/**
 * Where each copy goes. No two get one pocket: copies whose old pocket is free
 * take theirs first, then each that asks is offered the first pocket after the
 * binder's last card (gaps stay gaps, mtg-i1y.39).
 */
export function planReturns(
  state: CollectionState,
  copies: readonly CopyState[],
  choice: TakeApartChoice,
): Return[] {
  if (choice.all === "unfiled")
    return copies.map((copy) => ({ copy, to: UNFILED, question: null }));

  const taken = new Set<string>();
  const plans = new Map<CopyId, Return>();
  for (const copy of copies) {
    const home = copy.cameFrom;
    if (home?.kind !== "binder" && home?.kind !== "box") continue;
    const key = pocketKey(home);
    if (!isFree(state, home) || (key !== null && taken.has(key))) continue;
    if (key !== null) taken.add(key);
    plans.set(copy.id, { copy, to: home, question: null });
  }

  // The last card of each binder, counting the ones going back into it.
  const last = new Map<BinderId, number>();
  const fill = (place: Location) => {
    if (place.kind === "binder")
      last.set(place.binderId, Math.max(last.get(place.binderId) ?? -1, indexOf(place)));
  };
  for (const copy of state.copies.values()) if (!copy.gone) fill(copy.location);
  for (const { to } of plans.values()) fill(to);

  return copies.map((copy) => {
    const planned = plans.get(copy.id);
    if (planned) return planned;
    const cameFrom = copy.cameFrom;
    const offered = cameFrom && offerFor(state, cameFrom, last);
    if (!cameFrom || !offered) return { copy, to: UNFILED, question: null };
    const accepted = choice.answers.get(copy.id) === "offered";
    // Only a pocket that is used moves the next offer on, so a refused one leaves no gap.
    if (accepted) fill(offered);
    return {
      copy,
      to: accepted ? offered : UNFILED,
      question: {
        kind: cameFrom.kind === "deck" ? "other-deck" : "pocket-taken",
        cameFrom,
        offered,
      },
    };
  });
}

/** What to offer instead of a place a copy cannot simply go back to; null when nothing is. */
function offerFor(
  state: CollectionState,
  cameFrom: Location,
  last: ReadonlyMap<BinderId, number>,
): Location | null {
  if (cameFrom.kind === "binder")
    return pocketAt(cameFrom.binderId, (last.get(cameFrom.binderId) ?? -1) + 1);
  if (cameFrom.kind !== "deck") return null;
  const side = { ...cameFrom, part: "side" } as const;
  return isFree(state, side) ? side : null;
}
