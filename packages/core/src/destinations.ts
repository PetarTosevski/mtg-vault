import { BINDER_COLUMNS, BINDER_ROWS } from "@mtg/protocol";
import type { BinderId, BinderPocket, Intake, IntakeDestination } from "@mtg/protocol";
import type { CopyState } from "./collection.ts";

/** Where new cards go until the user chooses (decision mtg-i1y.36). */
export const DEFAULT_DESTINATIONS: Readonly<Record<Intake, IntakeDestination>> = {
  search: { kind: "unfiled" },
  import: { kind: "unfiled" },
  trade: { kind: "from-trade" },
  scan: { kind: "unfiled" },
};

/**
 * The `count` pockets after the last filled one, in reading order and on to
 * new pages. Gaps before it stay empty (decision mtg-i1y.88).
 */
export function pocketsAfterLast(
  copies: Iterable<CopyState>,
  binderId: BinderId,
  count: number,
): BinderPocket[] {
  const perPage = BINDER_ROWS * BINDER_COLUMNS;
  let next = 0;
  for (const { gone, location } of copies) {
    if (gone || location.kind !== "binder" || location.binderId !== binderId) continue;
    const { page, row, column } = location;
    next = Math.max(next, (page - 1) * perPage + (row - 1) * BINDER_COLUMNS + column);
  }
  return Array.from({ length: count }, (_, i) => {
    const at = next + i;
    return {
      kind: "binder",
      binderId,
      page: Math.floor(at / perPage) + 1,
      row: Math.floor((at % perPage) / BINDER_COLUMNS) + 1,
      column: (at % BINDER_COLUMNS) + 1,
    };
  });
}

export function sameDestination(a: IntakeDestination, b: IntakeDestination): boolean {
  switch (a.kind) {
    case "unfiled":
    case "from-trade":
      return b.kind === a.kind;
    case "binder":
      return b.kind === "binder" && a.binderId === b.binderId;
    case "box":
      return b.kind === "box" && a.boxId === b.boxId && a.sectionId === b.sectionId;
  }
}
