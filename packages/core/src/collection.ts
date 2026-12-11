import type {
  BinderId,
  BoxId,
  CopyAttributes,
  CopyGone,
  CopyId,
  EventId,
  Location,
  PrintingId,
  SectionId,
  VaultEvent,
} from "@mtg/protocol";
import { VaultError, isCollectionErrorCode } from "./errors.ts";
import type { CollectionErrorCode } from "./errors.ts";

export interface CopyState {
  readonly id: CopyId;
  readonly printingId: PrintingId;
  readonly attributes: CopyAttributes;
  /** Where it is; for a copy that left the collection, the place it left from. */
  readonly location: Location;
  /** Set once the copy left the collection (tracer 7); null while it is owned. */
  readonly gone: CopyGone | null;
}

/** The pocket a copy holds: none once it left the collection (its pocket stays empty, mtg-i1y.39). */
export function heldPocket(copy: CopyState): string | null {
  return copy.gone ? null : pocketKey(copy.location);
}

export interface BinderState {
  readonly id: BinderId;
  readonly name: string;
}

export interface BoxState {
  readonly id: BoxId;
  readonly name: string;
  /** In divider order. Empty for a box without sections. */
  readonly sections: readonly { readonly id: SectionId; readonly name: string }[];
}

/** Where every copy is, derived from the event log (rule 8, D4). */
export interface CollectionState {
  readonly copies: ReadonlyMap<CopyId, CopyState>;
  readonly binders: ReadonlyMap<BinderId, BinderState>;
  readonly boxes: ReadonlyMap<BoxId, BoxState>;
  /** Which copy is in each binder pocket (`pocketKey`): one copy per pocket (D5). */
  readonly pockets: ReadonlyMap<string, CopyId>;
  readonly applied: ReadonlySet<EventId>;
}

export const emptyCollection: CollectionState = {
  copies: new Map(),
  binders: new Map(),
  boxes: new Map(),
  pockets: new Map(),
  applied: new Set(),
};

/** A binder pocket's key in `CollectionState.pockets`; null for any other place. */
export function pocketKey(location: Location): string | null {
  return location.kind === "binder"
    ? `${location.binderId}:${location.page}:${location.row}:${location.column}`
    : null;
}

export function sameLocation(a: Location, b: Location): boolean {
  switch (a.kind) {
    case "unfiled":
      return b.kind === "unfiled";
    case "binder":
      return pocketKey(a) === pocketKey(b);
    case "box":
      return b.kind === "box" && a.boxId === b.boxId && a.sectionId === b.sectionId;
  }
}

function fail(code: CollectionErrorCode): never {
  throw new VaultError(code);
}

/** Refuses a place that does not exist: an unknown binder, box or section (or a section in a box without sections). */
function requirePlace(state: CollectionState, location: Location): void {
  switch (location.kind) {
    case "unfiled":
      return;
    case "binder":
      if (!state.binders.has(location.binderId)) fail("PLACE_UNKNOWN");
      return;
    case "box": {
      const box = state.boxes.get(location.boxId) ?? fail("PLACE_UNKNOWN");
      const valid =
        location.sectionId === null
          ? box.sections.length === 0
          : box.sections.some((section) => section.id === location.sectionId);
      if (!valid) fail("PLACE_UNKNOWN");
      return;
    }
  }
}

/** The copy, if it is where the event says it was (else a stale view: COPY_NOT_THERE). */
function copyAt(state: CollectionState, copyId: CopyId, from: Location): CopyState {
  const copy = state.copies.get(copyId) ?? fail("COPY_NOT_FOUND");
  if (copy.gone) fail("COPY_GONE");
  if (!sameLocation(copy.location, from)) fail("COPY_NOT_THERE");
  return copy;
}

/** Puts copies at new places, keeping the pocket index in step (D5). */
function relocate(
  state: CollectionState,
  moves: readonly { copy: CopyState; to: Location }[],
): Pick<CollectionState, "copies" | "pockets"> {
  const copies = new Map(state.copies);
  const pockets = new Map(state.pockets);
  for (const { copy } of moves) {
    const key = pocketKey(copy.location);
    if (key !== null) pockets.delete(key);
  }
  for (const { copy, to } of moves) {
    const key = pocketKey(to);
    if (key !== null) {
      if (pockets.has(key)) fail("POCKET_TAKEN");
      pockets.set(key, copy.id);
    }
    copies.set(copy.id, { ...copy, location: to });
  }
  return { copies, pockets };
}

/**
 * Applies one event. Applying an event that was already applied returns the
 * same state (rule 11). An event that would break the location invariant
 * throws a VaultError before anything changes (D5).
 */
export function applyEvent(state: CollectionState, event: VaultEvent): CollectionState {
  if (state.applied.has(event.id)) return state;
  const applied = new Set(state.applied).add(event.id);
  switch (event.type) {
    case "copy.added": {
      if (state.copies.has(event.copyId)) fail("COPY_ALREADY_EXISTS");
      requirePlace(state, event.to);
      const copy: CopyState = {
        id: event.copyId,
        printingId: event.printingId,
        attributes: event.attributes,
        location: { kind: "unfiled" },
        gone: null,
      };
      return {
        ...state,
        ...relocate({ ...state, copies: new Map(state.copies).set(copy.id, copy) }, [
          { copy, to: event.to },
        ]),
        applied,
      };
    }
    case "binder.created":
      if (state.binders.has(event.binderId)) fail("PLACE_ALREADY_EXISTS");
      return {
        ...state,
        binders: new Map(state.binders).set(event.binderId, {
          id: event.binderId,
          name: event.name,
        }),
        applied,
      };
    case "box.created":
      if (state.boxes.has(event.boxId)) fail("PLACE_ALREADY_EXISTS");
      return {
        ...state,
        boxes: new Map(state.boxes).set(event.boxId, {
          id: event.boxId,
          name: event.name,
          sections: event.sections,
        }),
        applied,
      };
    case "copy.moved": {
      const copy = copyAt(state, event.copyId, event.from);
      if (sameLocation(event.from, event.to)) fail("SAME_PLACE");
      requirePlace(state, event.to);
      return { ...state, ...relocate(state, [{ copy, to: event.to }]), applied };
    }
    case "copies.swapped": {
      if (event.a === event.b) fail("SWAP_WITH_ITSELF");
      const a = copyAt(state, event.a, event.aFrom);
      const b = copyAt(state, event.b, event.bFrom);
      return {
        ...state,
        ...relocate(state, [
          { copy: a, to: event.bFrom },
          { copy: b, to: event.aFrom },
        ]),
        applied,
      };
    }
    case "copy.removed": {
      const copy = copyAt(state, event.copyId, event.from);
      const pockets = new Map(state.pockets);
      const key = pocketKey(copy.location);
      if (key !== null) pockets.delete(key);
      const gone = { by: event.id, why: event.removal };
      return {
        ...state,
        copies: new Map(state.copies).set(copy.id, { ...copy, gone }),
        pockets,
        applied,
      };
    }
    case "copy.restored": {
      const copy = state.copies.get(event.copyId) ?? fail("COPY_NOT_FOUND");
      // Only the removal that took it out can be undone, and only once.
      if (copy.gone?.by !== event.undoes) fail("UNDO_NOT_POSSIBLE");
      requirePlace(state, event.to);
      const pockets = new Map(state.pockets);
      const key = pocketKey(event.to);
      if (key !== null) {
        if (pockets.has(key)) fail("POCKET_TAKEN");
        pockets.set(key, copy.id);
      }
      return {
        ...state,
        copies: new Map(state.copies).set(copy.id, { ...copy, location: event.to, gone: null }),
        pockets,
        applied,
      };
    }
  }
}

/** An event replay had to skip, and the collection rule it breaks. */
export interface SkippedEvent {
  readonly event: VaultEvent;
  readonly code: CollectionErrorCode;
}

/**
 * Applies events in order to `from` (the empty collection by default),
 * skipping and reporting each one that breaks a rule instead of failing.
 * Devices rebuild from their log with it: the server refuses stale moves
 * (tracer 5b), but until this device has sent its own changes and heard back,
 * an event pulled from another device can meet a local one it conflicts with.
 * The server checks a push with it, starting from the part of the collection
 * the push touches (`checking.ts`).
 */
export function replay(
  events: Iterable<VaultEvent>,
  from: CollectionState = emptyCollection,
): {
  state: CollectionState;
  skipped: SkippedEvent[];
} {
  let state = from;
  const skipped: SkippedEvent[] = [];
  for (const event of events) {
    try {
      state = applyEvent(state, event);
    } catch (error) {
      if (!(error instanceof VaultError) || !isCollectionErrorCode(error.code)) throw error;
      skipped.push({ event, code: error.code });
    }
  }
  return { state, skipped };
}
