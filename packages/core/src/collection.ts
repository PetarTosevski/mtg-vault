import { addedTo, copyOf, inOneCopy as workOn } from "./working-copy.ts";
import { NO_DETAILS, NO_MARKS } from "@mtg/protocol";
import type {
  BinderId,
  Bracket,
  CardRoleChoice,
  RoleTarget,
  PlaceScheme,
  BoxId,
  CopyAttributes,
  CopyChanges,
  CopyDetails,
  CopyGone,
  CopyId,
  CopyMarks,
  DeckFace,
  DeckFormat,
  DeckId,
  DeckKind,
  DeckLine,
  DeckPart,
  EventId,
  Intake,
  IntakeDestination,
  Location,
  PriceMarket,
  OracleId,
  PrintingId,
  SectionId,
  VaultEvent,
  Wish,
  WishId,
} from "@mtg/protocol";
import { hasPart } from "./decks.ts";
import { VaultError, isCollectionErrorCode } from "./errors.ts";
import type { CollectionErrorCode } from "./errors.ts";

export interface CopyState {
  readonly id: CopyId;
  readonly printingId: PrintingId;
  readonly attributes: CopyAttributes;
  /** Where it is; for a copy that left the collection, the place it left from. */
  readonly location: Location;
  /**
   * For a copy in a deck, the place it had before it went into that deck: where
   * it goes back to when the deck is taken apart (tracer 8e). Null elsewhere.
   */
  readonly cameFrom: Location | null;
  /** Set once the copy left the collection (tracer 7); null while it is owned. */
  readonly gone: CopyGone | null;
  /** The trade (its event id) that brought the copy in; null for any other way in. */
  readonly receivedIn: EventId | null;
  /** Purchase, flags, grading and note (tracer C1); `NO_DETAILS` until edited. */
  readonly details: CopyDetails;
  /**
   * Lent, for sale, for trade (tracer C2). They follow the copy when it moves,
   * and one that left keeps them, so undoing that brings them back.
   */
  readonly marks: CopyMarks;
}

/** The pocket a copy holds: none once it left the collection (its pocket stays empty, mtg-i1y.39). */
export function heldPocket(copy: CopyState): string | null {
  return copy.gone ? null : pocketKey(copy.location);
}

export interface BinderState {
  readonly id: BinderId;
  readonly name: string;
  /** A trade binder: every card in it is for trade (tracer C2). */
  readonly forTrade: boolean;
  /** What the binder is for; null without a scheme (tracer F1). */
  readonly scheme: PlaceScheme | null;
  /** Anyone with its link can see it (decision mtg-i1y.122). */
  readonly public: boolean;
}

export interface BoxState {
  readonly id: BoxId;
  readonly name: string;
  /** In divider order. Empty for a box without sections. */
  readonly sections: readonly { readonly id: SectionId; readonly name: string }[];
  /** What the box is for; null without a scheme (tracer F2). */
  readonly scheme: PlaceScheme | null;
}

export interface DeckState {
  readonly id: DeckId;
  readonly name: string;
  readonly format: DeckFormat;
  /** Built decks hold real copies; list decks also list cards (tracer 8c). */
  readonly deckKind: DeckKind;
  /** A list deck's lines, in the order first listed; always empty for a built deck. */
  readonly lines: readonly DeckLine[];
  /**
   * Proxies, by card and part (tracer C3): cards of a built deck besides its
   * copies; in a list deck they fill what no real copy fills (`fillList`).
   */
  readonly proxies: readonly DeckLine[];
  /** The card the user picked as its face (tracer 8h); null for none. */
  readonly face: DeckFace | null;
  /** The tokens linked to it (tracer F6), in the order linked: printings, not copies. */
  readonly tokens: readonly PrintingId[];
  /** The Commander bracket it aims for (tracer G4); null for none. */
  readonly bracket: Bracket | null;
  /** What its owner wrote about it; empty for nothing (decision mtg-i1y.119). */
  readonly description: string;
  /** What it does, in its owner's words: "Big Mana", "Burn" (decision mtg-i1y.119). */
  readonly roles: readonly string[];
  /** Anyone with its link can see it (decision mtg-i1y.119). */
  readonly public: boolean;
  /** The cards its owner picked for its poster; none when the app picks (decision mtg-i1y.119). */
  readonly highlights: readonly OracleId[];
  /** The roles the user corrected for its cards (mtg-i1y.59). */
  readonly cardRoles: readonly CardRoleChoice[];
  /** How many cards of a role it aims for, where the user changed it (mtg-e3t.73). */
  readonly roleTargets: readonly RoleTarget[];
  /** Deleted by the user (tracer 8e): no longer a place, kept so its id is never used again. */
  readonly deleted: boolean;
}

/** An entry on the wishlist (tracer W1). */
export interface WishState extends Readonly<Wish> {
  readonly id: WishId;
  /** Taken off the wishlist: kept so its id is never used again. */
  readonly removed: boolean;
}

/** Where every copy is, derived from the event log (rule 8, D4). */
export interface CollectionState {
  readonly copies: ReadonlyMap<CopyId, CopyState>;
  readonly binders: ReadonlyMap<BinderId, BinderState>;
  readonly boxes: ReadonlyMap<BoxId, BoxState>;
  readonly decks: ReadonlyMap<DeckId, DeckState>;
  readonly wishes: ReadonlyMap<WishId, WishState>;
  /** Where new cards go, for each kind of intake the user chose a destination for (tracer F1). */
  readonly destinations: ReadonlyMap<Intake, IntakeDestination>;
  /** The market the user chose for prices; null until they choose (tracer V1). */
  readonly priceSource: PriceMarket | null;
  /** Which copy is in each binder pocket (`pocketKey`): one copy per pocket (D5). */
  readonly pockets: ReadonlyMap<string, CopyId>;
  readonly applied: ReadonlySet<EventId>;
}

export const emptyCollection: CollectionState = {
  copies: new Map(),
  binders: new Map(),
  boxes: new Map(),
  decks: new Map(),
  wishes: new Map(),
  destinations: new Map(),
  priceSource: null,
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
    case "from-trade":
      return b.kind === a.kind;
    case "binder":
      return pocketKey(a) === pocketKey(b);
    case "box":
      return b.kind === "box" && a.boxId === b.boxId && a.sectionId === b.sectionId;
    case "deck":
      return b.kind === "deck" && a.deckId === b.deckId && a.part === b.part;
  }
}

function fail(code: CollectionErrorCode): never {
  throw new VaultError(code);
}

/** A deck that exists and was not deleted. */
function liveDeck(state: CollectionState, deckId: DeckId): DeckState {
  const deck = state.decks.get(deckId);
  return deck && !deck.deleted ? deck : fail("PLACE_UNKNOWN");
}

/** A wish that is still on the wishlist. */
function liveWish(state: CollectionState, wishId: WishId): WishState {
  const wish = state.wishes.get(wishId);
  return wish && !wish.removed ? wish : fail("WISH_UNKNOWN");
}

/** Whether a copy can be put there: the place exists and, for a pocket, is empty. */
export function isFree(state: CollectionState, location: Location): boolean {
  try {
    requirePlace(state, location);
  } catch (error) {
    if (error instanceof VaultError) return false;
    throw error;
  }
  return !state.pockets.has(pocketKey(location) ?? "");
}

/** Refuses a place that does not exist: an unknown binder, box, section or deck (a section in a box without sections, or a commander slot the format does not have). */
function requirePlace(state: CollectionState, location: Location | IntakeDestination): void {
  switch (location.kind) {
    case "unfiled":
    case "from-trade":
      return;
    case "binder":
      if (!state.binders.has(location.binderId)) fail("PLACE_UNKNOWN");
      return;
    case "deck": {
      const deck = liveDeck(state, location.deckId);
      if (!hasPart(deck.format, location.part)) fail("PLACE_UNKNOWN");
      return;
    }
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

/** A list deck that has `part` (a commander slot only in formats with one). */
function listDeck(state: CollectionState, deckId: DeckId, part: DeckPart): DeckState {
  requirePlace(state, { kind: "deck", deckId, part });
  const deck = liveDeck(state, deckId);
  if (deck.deckKind !== "list") fail("NOT_A_LIST_DECK");
  return deck;
}

const sameLine = (line: DeckLine, other: { oracleId: string; part: DeckPart }) =>
  line.oracleId === other.oracleId && line.part === other.part;

/** The lines with one more of a card, or one fewer; null if there is none to take off. */
function counted(
  lines: readonly DeckLine[],
  { oracleId, part }: Pick<DeckLine, "oracleId" | "part">,
  by: 1 | -1,
): readonly DeckLine[] | null {
  const line = lines.find((l) => sameLine(l, { oracleId, part }));
  if (!line) return by === 1 ? [...lines, { oracleId, part, count: 1 }] : null;
  return line.count + by === 0
    ? lines.filter((l) => l !== line)
    : lines.map((l) => (l === line ? { ...l, count: l.count + by } : l));
}

/** A deck's lines in another format: those in a slot it lacks join the deck's cards, alike ones as one. */
export function inFormat(lines: readonly DeckLine[], format: DeckFormat): readonly DeckLine[] {
  const kept: DeckLine[] = [];
  for (const line of lines) {
    const part = hasPart(format, line.part) ? line.part : "main";
    const at = kept.findIndex((other) => sameLine(other, { ...line, part }));
    const same = kept[at];
    if (same) kept[at] = { ...same, count: same.count + line.count };
    else kept.push({ ...line, part });
  }
  return kept;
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
  const copies = copyOf(state.copies);
  const pockets = copyOf(state.pockets);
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
    copies.set(copy.id, { ...copy, location: to, cameFrom: originAt(copy, to) });
  }
  return { copies, pockets };
}

/** Where a copy now at `to` came from: kept while it stays in one deck, in whichever part. */
function originAt(copy: CopyState, to: Location): Location | null {
  if (to.kind !== "deck") return null;
  const from = copy.location;
  return from.kind === "deck" && from.deckId === to.deckId ? copy.cameFrom : from;
}

/**
 * Applies one event. Applying an event that was already applied returns the
 * same state (rule 11). An event that would break the location invariant
 * throws a VaultError before anything changes (D5).
 */
export function applyEvent(state: CollectionState, event: VaultEvent): CollectionState {
  if (state.applied.has(event.id)) return state;
  const applied = addedTo(state.applied, event.id);
  switch (event.type) {
    case "copy.added": {
      if (state.copies.has(event.copyId)) fail("COPY_ALREADY_EXISTS");
      requirePlace(state, event.to);
      const copy: CopyState = {
        id: event.copyId,
        printingId: event.printingId,
        attributes: event.attributes,
        location: { kind: "unfiled" },
        cameFrom: null,
        gone: null,
        receivedIn: null,
        details: NO_DETAILS,
        marks: NO_MARKS,
      };
      return {
        ...state,
        ...relocate({ ...state, copies: copyOf(state.copies).set(copy.id, copy) }, [
          { copy, to: event.to },
        ]),
        applied,
      };
    }
    case "binder.created":
      if (state.binders.has(event.binderId)) fail("PLACE_ALREADY_EXISTS");
      return {
        ...state,
        binders: copyOf(state.binders).set(event.binderId, {
          id: event.binderId,
          name: event.name,
          forTrade: false,
          scheme: null,
          public: false,
        }),
        applied,
      };
    case "binder.marked": {
      const binder = state.binders.get(event.binderId) ?? fail("PLACE_UNKNOWN");
      const marked: BinderState = { ...binder, forTrade: event.forTrade };
      return { ...state, binders: copyOf(state.binders).set(binder.id, marked), applied };
    }
    case "binder.scheme-set": {
      const binder = state.binders.get(event.binderId) ?? fail("PLACE_UNKNOWN");
      const schemed: BinderState = { ...binder, scheme: event.scheme };
      return { ...state, binders: copyOf(state.binders).set(binder.id, schemed), applied };
    }
    case "binder.shared": {
      const binder = state.binders.get(event.binderId) ?? fail("PLACE_UNKNOWN");
      const shared: BinderState = { ...binder, public: event.public };
      return { ...state, binders: copyOf(state.binders).set(binder.id, shared), applied };
    }
    case "box.created":
      if (state.boxes.has(event.boxId)) fail("PLACE_ALREADY_EXISTS");
      return {
        ...state,
        boxes: copyOf(state.boxes).set(event.boxId, {
          id: event.boxId,
          name: event.name,
          sections: event.sections,
          scheme: null,
        }),
        applied,
      };
    case "box.scheme-set": {
      const box = state.boxes.get(event.boxId) ?? fail("PLACE_UNKNOWN");
      const schemed: BoxState = { ...box, scheme: event.scheme };
      return { ...state, boxes: copyOf(state.boxes).set(box.id, schemed), applied };
    }
    case "deck.created":
      if (state.decks.has(event.deckId)) fail("PLACE_ALREADY_EXISTS");
      return {
        ...state,
        decks: copyOf(state.decks).set(event.deckId, {
          id: event.deckId,
          name: event.name,
          format: event.format,
          // Decks created before list decks have no kind: they are built decks (rule 7).
          deckKind: event.deckKind ?? "built",
          lines: [],
          proxies: [],
          face: null,
          tokens: [],
          bracket: null,
          description: "",
          roles: [],
          public: false,
          highlights: [],
          cardRoles: [],
          roleTargets: [],
          deleted: false,
        }),
        applied,
      };
    case "deck.line.added": {
      const deck = listDeck(state, event.deckId, event.part);
      const lines = counted(deck.lines, event, 1) ?? deck.lines;
      return { ...state, decks: copyOf(state.decks).set(deck.id, { ...deck, lines }), applied };
    }
    case "deck.line.removed": {
      const deck = listDeck(state, event.deckId, event.part);
      const lines = counted(deck.lines, event, -1) ?? fail("NOT_ON_THE_LIST");
      return { ...state, decks: copyOf(state.decks).set(deck.id, { ...deck, lines }), applied };
    }
    case "deck.proxy.added":
    case "deck.proxy.removed": {
      const { deckId, part } = event;
      requirePlace(state, { kind: "deck", deckId, part });
      const deck = liveDeck(state, deckId);
      const by = event.type === "deck.proxy.added" ? 1 : -1;
      const proxies = counted(deck.proxies, event, by) ?? fail("NO_SUCH_PROXY");
      return { ...state, decks: copyOf(state.decks).set(deck.id, { ...deck, proxies }), applied };
    }
    case "deck.became-list": {
      const deck = liveDeck(state, event.deckId);
      if (deck.deckKind !== "built") fail("NOT_A_BUILT_DECK");
      for (const { part } of event.lines)
        requirePlace(state, { kind: "deck", deckId: deck.id, part });
      const list: DeckState = { ...deck, deckKind: "list", lines: event.lines, proxies: [] };
      return { ...state, decks: copyOf(state.decks).set(deck.id, list), applied };
    }
    case "deck.became-built": {
      const deck = liveDeck(state, event.deckId);
      // Two devices may both see the deck completed: the second changes nothing.
      if (deck.deckKind === "built") return { ...state, applied };
      const built: DeckState = { ...deck, deckKind: "built", lines: [], proxies: [] };
      return { ...state, decks: copyOf(state.decks).set(deck.id, built), applied };
    }
    case "deck.face-chosen": {
      const deck: DeckState = { ...liveDeck(state, event.deckId), face: event.face };
      return { ...state, decks: copyOf(state.decks).set(deck.id, deck), applied };
    }
    case "deck.token.linked":
    case "deck.token.unlinked": {
      const deck = liveDeck(state, event.deckId);
      const others = deck.tokens.filter((id) => id !== event.printingId);
      const tokens = event.type === "deck.token.linked" ? [...others, event.printingId] : others;
      // A token already linked keeps its place in the list.
      const same = tokens.length === deck.tokens.length;
      const next: DeckState = same ? deck : { ...deck, tokens };
      return { ...state, decks: copyOf(state.decks).set(deck.id, next), applied };
    }
    case "deck.bracket.targeted": {
      const deck: DeckState = { ...liveDeck(state, event.deckId), bracket: event.bracket };
      return { ...state, decks: copyOf(state.decks).set(deck.id, deck), applied };
    }
    case "deck.described": {
      const { description } = event;
      const deck: DeckState = { ...liveDeck(state, event.deckId), description };
      return { ...state, decks: copyOf(state.decks).set(deck.id, deck), applied };
    }
    case "deck.roles-set": {
      const deck: DeckState = { ...liveDeck(state, event.deckId), roles: event.roles };
      return { ...state, decks: copyOf(state.decks).set(deck.id, deck), applied };
    }
    case "deck.highlights-set": {
      const deck: DeckState = { ...liveDeck(state, event.deckId), highlights: event.cards };
      return { ...state, decks: copyOf(state.decks).set(deck.id, deck), applied };
    }
    case "deck.card-role-set": {
      const deck = liveDeck(state, event.deckId);
      const { oracleId, role } = event;
      const others = deck.cardRoles.filter((one) => one.oracleId !== oracleId);
      const cardRoles = role === null ? others : [...others, { oracleId, role }];
      return { ...state, decks: copyOf(state.decks).set(deck.id, { ...deck, cardRoles }), applied };
    }
    case "deck.role-targeted": {
      const deck = liveDeck(state, event.deckId);
      const { role, count } = event;
      const others = deck.roleTargets.filter((one) => one.role !== role);
      const roleTargets = count === null ? others : [...others, { role, count }];
      const next: DeckState = { ...deck, roleTargets };
      return { ...state, decks: copyOf(state.decks).set(deck.id, next), applied };
    }
    case "deck.shared": {
      const deck: DeckState = { ...liveDeck(state, event.deckId), public: event.public };
      return { ...state, decks: copyOf(state.decks).set(deck.id, deck), applied };
    }
    case "deck.format-changed": {
      const deck = liveDeck(state, event.deckId);
      const { format } = event;
      for (const { gone, location } of state.copies.values())
        if (
          !gone &&
          location.kind === "deck" &&
          location.deckId === deck.id &&
          !hasPart(format, location.part)
        )
          fail("DECK_SLOT_IN_USE");
      const lines = inFormat(deck.lines, format);
      const proxies = inFormat(deck.proxies, format);
      return {
        ...state,
        decks: copyOf(state.decks).set(deck.id, { ...deck, format, lines, proxies }),
        applied,
      };
    }
    case "deck.deleted": {
      const deck = liveDeck(state, event.deckId);
      for (const { gone, location } of state.copies.values())
        if (!gone && location.kind === "deck" && location.deckId === deck.id)
          fail("DECK_NOT_EMPTY");
      const deleted: DeckState = { ...deck, lines: [], proxies: [], deleted: true };
      return { ...state, decks: copyOf(state.decks).set(deck.id, deleted), applied };
    }
    case "wish.added": {
      if (state.wishes.has(event.wishId)) fail("WISH_ALREADY_EXISTS");
      const wish: WishState = { ...event.wish, id: event.wishId, removed: false };
      return { ...state, wishes: copyOf(state.wishes).set(wish.id, wish), applied };
    }
    case "wish.changed": {
      const wish = liveWish(state, event.wishId);
      const { target, count, priority, minCondition, decks } = event.changes;
      const changed: WishState = {
        ...wish,
        target: target ?? wish.target,
        count: count ?? wish.count,
        priority: priority ?? wish.priority,
        minCondition: or(minCondition, wish.minCondition),
        decks: decks ?? wish.decks,
      };
      return { ...state, wishes: copyOf(state.wishes).set(wish.id, changed), applied };
    }
    case "wish.removed": {
      const wish: WishState = { ...liveWish(state, event.wishId), removed: true };
      return { ...state, wishes: copyOf(state.wishes).set(wish.id, wish), applied };
    }
    case "intake.destination-chosen":
      requirePlace(state, event.to);
      return {
        ...state,
        destinations: copyOf(state.destinations).set(event.intake, event.to),
        applied,
      };
    case "prices.source-chosen":
      return { ...state, priceSource: event.source, applied };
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
      const next = editable(state);
      takeOut(next, copy, { by: event.id, why: event.removal });
      return { ...state, ...next, applied };
    }
    case "copy.restored": {
      const copy = state.copies.get(event.copyId) ?? fail("COPY_NOT_FOUND");
      // Only the removal that took it out can be undone, and only once.
      if (copy.gone?.by !== event.undoes) fail("UNDO_NOT_POSSIBLE");
      const next = editable(state);
      putAt(state, next, copy, event.to);
      return { ...state, ...next, applied };
    }
    case "trade.made": {
      const next = editable(state);
      for (const given of event.gave) {
        const copy = copyAt({ ...state, ...next }, given.copyId, given.from);
        takeOut(next, copy, { by: event.id, why: { kind: "traded" } });
      }
      for (const got of event.received) {
        if (next.copies.has(got.copyId)) fail("COPY_ALREADY_EXISTS");
        const copy: CopyState = {
          id: got.copyId,
          printingId: got.printingId,
          attributes: got.attributes,
          location: { kind: "from-trade" },
          cameFrom: null,
          gone: null,
          receivedIn: event.id,
          details: NO_DETAILS,
          marks: NO_MARKS,
        };
        putAt(state, next, copy, got.to ?? copy.location);
      }
      return { ...state, ...next, applied };
    }
    case "copy.edited": {
      const copy = state.copies.get(event.copyId) ?? fail("COPY_NOT_FOUND");
      if (copy.gone) fail("COPY_GONE");
      return {
        ...state,
        copies: copyOf(state.copies).set(copy.id, edit(copy, event.changes)),
        applied,
      };
    }
    case "copy.marked": {
      const copy = state.copies.get(event.copyId) ?? fail("COPY_NOT_FOUND");
      if (copy.gone) fail("COPY_GONE");
      const { lent, forSale, forTrade } = event.changes;
      const marks: CopyMarks = {
        lent: or(lent, copy.marks.lent),
        forSale: or(forSale, copy.marks.forSale),
        forTrade: forTrade ?? copy.marks.forTrade,
      };
      return { ...state, copies: copyOf(state.copies).set(copy.id, { ...copy, marks }), applied };
    }
    case "trade.undone": {
      const next = editable(state);
      // The cards received leave first, so a given card can return to a pocket one of them took.
      for (const copyId of new Set(event.received)) {
        const copy = next.copies.get(copyId) ?? fail("COPY_NOT_FOUND");
        if (copy.receivedIn !== event.undoes || copy.gone) fail("UNDO_NOT_POSSIBLE");
        takeOut(next, copy, { by: event.id, why: { kind: "trade-undone" } });
      }
      for (const given of event.gave) {
        const copy = next.copies.get(given.copyId) ?? fail("COPY_NOT_FOUND");
        if (copy.gone?.by !== event.undoes) fail("UNDO_NOT_POSSIBLE");
        putAt(state, next, copy, given.to);
      }
      return { ...state, ...next, applied };
    }
  }
}

/**
 * The copy with the edit's fields set (tracer C1). Only the fields the edit
 * names change, so two devices' edits of different fields both count, and of
 * the same field, the later one wins.
 */
function edit(copy: CopyState, changes: CopyChanges): CopyState {
  const { attributes, details } = copy;
  return {
    ...copy,
    printingId: changes.printingId ?? copy.printingId,
    attributes: {
      finish: changes.finish ?? attributes.finish,
      condition: changes.condition ?? attributes.condition,
      language: changes.language ?? attributes.language,
    },
    // `null` clears a price, date, grading or note; a missing field stays as it was.
    details: {
      purchasePrice: or(changes.purchasePrice, details.purchasePrice),
      purchaseDate: or(changes.purchaseDate, details.purchaseDate),
      signed: changes.signed ?? details.signed,
      altered: changes.altered ?? details.altered,
      misprint: changes.misprint ?? details.misprint,
      grading: or(changes.grading, details.grading),
      note: or(changes.note, details.note),
    },
  };
}

const or = <T>(change: T | undefined, current: T): T => (change === undefined ? current : change);

/** Copies of the maps an event changes, to edit before they become the new state. */
function editable(state: CollectionState): {
  copies: Map<CopyId, CopyState>;
  pockets: Map<string, CopyId>;
} {
  return { copies: copyOf(state.copies), pockets: copyOf(state.pockets) };
}

/** The copy leaves the collection; its pocket stays empty (mtg-i1y.39). */
function takeOut(
  next: ReturnType<typeof editable>,
  copy: CopyState,
  gone: NonNullable<CopyState["gone"]>,
): void {
  const key = pocketKey(copy.location);
  if (key !== null && next.pockets.get(key) === copy.id) next.pockets.delete(key);
  next.copies.set(copy.id, { ...copy, gone });
}

/** A copy that left, or was just received, is in the collection at `to`, which must exist and, for a pocket, be empty. */
function putAt(
  state: CollectionState,
  next: ReturnType<typeof editable>,
  copy: CopyState,
  to: Location,
): void {
  requirePlace(state, to);
  const key = pocketKey(to);
  if (key !== null) {
    if (next.pockets.has(key)) fail("POCKET_TAKEN");
    next.pockets.set(key, copy.id);
  }
  next.copies.set(copy.id, { ...copy, location: to, cameFrom: originAt(copy, to), gone: null });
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
  const skipped: SkippedEvent[] = [];
  const state = inOneCopy(from, (apply) => {
    for (const event of events) {
      try {
        apply(event);
      } catch (error) {
        if (!(error instanceof VaultError) || !isCollectionErrorCode(error.code)) throw error;
        skipped.push({ event, code: error.code });
      }
    }
  });
  return { state, skipped };
}

/**
 * Runs `work` with an `apply` that changes one copy of the collection, instead
 * of copying it for every event: a log of 10,000 cards replays in a moment.
 * An event that throws leaves the copy as it was before that event.
 */
function inOneCopy(
  from: CollectionState,
  work: (apply: (event: VaultEvent) => void) => void,
): CollectionState {
  return workOn(from, applyEvent, work);
}

/** Applies events that all have to hold: the first that breaks a rule throws, and `state` stays as it was. */
export function applyAll(state: CollectionState, events: readonly VaultEvent[]): CollectionState {
  return inOneCopy(state, (apply) => events.forEach(apply));
}
