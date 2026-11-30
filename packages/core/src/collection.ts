import type {
  CopyAttributes,
  CopyId,
  EventId,
  Location,
  PrintingId,
  VaultEvent,
} from "@mtg/protocol";
import { VaultError } from "./errors.ts";

export interface CopyState {
  readonly id: CopyId;
  readonly printingId: PrintingId;
  readonly attributes: CopyAttributes;
  readonly location: Location;
}

/** Where every copy is, derived from the event log (rule 8, D4). */
export interface CollectionState {
  readonly copies: ReadonlyMap<CopyId, CopyState>;
  readonly applied: ReadonlySet<EventId>;
}

export const emptyCollection: CollectionState = { copies: new Map(), applied: new Set() };

/**
 * Applies one event. Applying an event that was already applied returns the
 * same state (rule 11). An event that would break the location invariant
 * throws before anything changes (D5).
 */
export function applyEvent(state: CollectionState, event: VaultEvent): CollectionState {
  if (state.applied.has(event.id)) return state;
  const copies = new Map(state.copies);
  switch (event.type) {
    case "copy.added":
      if (copies.has(event.copyId)) throw new VaultError("COPY_ALREADY_EXISTS");
      copies.set(event.copyId, {
        id: event.copyId,
        printingId: event.printingId,
        attributes: event.attributes,
        location: event.to,
      });
      break;
  }
  return { copies, applied: new Set(state.applied).add(event.id) };
}

export function replay(events: Iterable<VaultEvent>): CollectionState {
  let state = emptyCollection;
  for (const event of events) state = applyEvent(state, event);
  return state;
}

export function sameLocation(a: Location, b: Location): boolean {
  return a.kind === b.kind;
}
