import type { CopyId, DeckPart, Location, OracleId, PrintingId } from "@mtg/protocol";
import type { CopyState, DeckState } from "./collection.ts";
import type { FilledLine, FilledList } from "./deck-list.ts";

/*
 * The pull list of a list deck (tracer 8d, decision mtg-i1y.83): for every
 * card the deck misses, which of the user's copies to fetch. Unfiled first,
 * then From Trade, bulk boxes and binders; a copy in a deck, or lent
 * to someone, is offered but never picked by itself. The user can pick another copy for any card.
 */

/** Which copies the user picked, or passed over, on this pull list. Never stored: only the moves are. */
export interface PullChoices {
  /** Copies picked by hand, and the part of the deck each is for. */
  readonly chosen: ReadonlyMap<CopyId, DeckPart>;
  /** Copies another was picked instead of: used again only when nothing else is left. */
  readonly passedOver: ReadonlySet<CopyId>;
}

export const NO_CHOICES: PullChoices = { chosen: new Map(), passedOver: new Set() };

export interface PullLine {
  readonly line: FilledLine;
  /** The copies to fetch for it, at most as many as it misses. */
  readonly picks: readonly CopyState[];
  /** The user's other copies of the card that could be used instead, in fetching order. */
  readonly options: readonly CopyState[];
}

/** Where to look first; null for a place a copy is never taken from by itself. */
const PLACE_ORDER: Readonly<Record<Location["kind"], number | null>> = {
  unfiled: 0,
  "from-trade": 1,
  box: 2,
  binder: 3,
  deck: null,
};

/** A lent copy is not there to fetch: like one in a deck, it is offered but never picked by itself. */
const isLoose = (copy: CopyState) =>
  PLACE_ORDER[copy.location.kind] !== null && copy.marks.lent === null;

/** The order to walk past places in: by kind of place, then place by place, and page by page in a binder. */
export function comparePlaces(a: Location, b: Location): number {
  if (a.kind !== b.kind)
    return (PLACE_ORDER[a.kind] ?? Infinity) - (PLACE_ORDER[b.kind] ?? Infinity);
  if (a.kind === "box" && b.kind === "box")
    return compare(a.boxId, b.boxId) || compare(a.sectionId ?? "", b.sectionId ?? "");
  if (a.kind === "binder" && b.kind === "binder")
    return (
      compare(a.binderId, b.binderId) || a.page - b.page || a.row - b.row || a.column - b.column
    );
  return 0;
}

/** Fetching order: `comparePlaces` of where the copies are. */
export const byPlace = (a: CopyState, b: CopyState) => comparePlaces(a.location, b.location);

const compare = (a: string, b: string) => (a < b ? -1 : a > b ? 1 : 0);

/** The copies not in any deck and not lent, in fetching order. */
export const looseCopies = (copies: readonly CopyState[]): CopyState[] =>
  copies.filter(isLoose).sort(byPlace);

/** What to fetch for each of the deck's lines, in their order; no copy is ever picked twice. */
export function pullList(
  deck: Pick<DeckState, "id">,
  filled: FilledList,
  copies: readonly CopyState[],
  oracleOf: (printingId: PrintingId) => OracleId | undefined,
  { chosen, passedOver }: PullChoices = NO_CHOICES,
): PullLine[] {
  const filling = new Set(filled.lines.flatMap((line) => line.copies.map((copy) => copy.id)));
  const free = new Map<OracleId, CopyState[]>();
  for (const copy of [...copies].sort(byPlace)) {
    const oracleId = oracleOf(copy.printingId);
    if (copy.gone || filling.has(copy.id) || oracleId === undefined) continue;
    free.set(oracleId, [...(free.get(oracleId) ?? []), copy]);
  }
  const usable = (line: FilledLine) =>
    (free.get(line.oracleId) ?? []).filter(
      ({ location }) =>
        !(location.kind === "deck" && location.deckId === deck.id && location.part === line.part),
    );

  // Copies picked by hand come first, for every line, before any is picked by itself.
  const picked = new Set<CopyId>();
  const byHand = filled.lines.map((line) => {
    const picks = usable(line)
      .filter((copy) => chosen.get(copy.id) === line.part)
      .slice(0, line.missing);
    for (const copy of picks) picked.add(copy.id);
    return picks;
  });
  const picksOf = filled.lines.map((line, n) => {
    const picks = [...(byHand[n] ?? [])];
    const loose = usable(line).filter(isLoose);
    const inTurn = [
      ...loose.filter((copy) => !passedOver.has(copy.id)),
      ...loose.filter((copy) => passedOver.has(copy.id)),
    ];
    for (const copy of inTurn) {
      if (picks.length === line.missing) break;
      if (picked.has(copy.id)) continue;
      picked.add(copy.id);
      picks.push(copy);
    }
    return picks;
  });
  return filled.lines.map((line, n) => ({
    line,
    picks: picksOf[n] ?? [],
    options: usable(line).filter((copy) => !picked.has(copy.id)),
  }));
}

/** The user picks `copyId` for a card in `part`, instead of the copy the list had. */
export function choosePull(
  choices: PullChoices,
  part: DeckPart,
  copyId: CopyId,
  instead: CopyId,
): PullChoices {
  const chosen = new Map(choices.chosen).set(copyId, part);
  chosen.delete(instead);
  const passedOver = new Set(choices.passedOver).add(instead);
  passedOver.delete(copyId);
  return { chosen, passedOver };
}
