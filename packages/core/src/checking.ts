import type { BinderId, BoxId, CopyId, DeckId, Location, VaultEvent, WishId } from "@mtg/protocol";
import { emptyCollection, heldPocket, pocketKey } from "./collection.ts";
import type {
  BinderState,
  BoxState,
  CollectionState,
  CopyState,
  DeckState,
  WishState,
} from "./collection.ts";

/*
 * Checking events against part of the collection (tracer 5b). The server keeps
 * where every copy is, one row per copy and per place, and checks a push with
 * the same rules as the devices (A7) without replaying the whole log: it loads
 * only what the pushed events touch (`footprint`), builds a collection from
 * those rows (`collectionOf`), runs `replay` from it, and writes back what
 * changed (`changedSince`).
 */

/** What applying some events reads: the copies, places and binder pockets they name. */
export interface Footprint {
  readonly copies: ReadonlySet<CopyId>;
  readonly binders: ReadonlySet<BinderId>;
  readonly boxes: ReadonlySet<BoxId>;
  readonly decks: ReadonlySet<DeckId>;
  readonly wishes: ReadonlySet<WishId>;
  /** Decks checked as a whole: every copy in them must be loaded (tracers 8e, 8h). */
  readonly wholeDecks: ReadonlySet<DeckId>;
  /** Pocket keys (`pocketKey`) whose occupant, if any, must be loaded. */
  readonly pockets: ReadonlySet<string>;
}

/**
 * Everything `applyEvent` can look at for these events. A copy loaded for the
 * footprint brings its own pocket with it, so a collection built from the
 * loaded rows has a consistent pocket index.
 */
export function footprint(events: Iterable<VaultEvent>): Footprint {
  const copies = new Set<CopyId>();
  const binders = new Set<BinderId>();
  const boxes = new Set<BoxId>();
  const decks = new Set<DeckId>();
  const wishes = new Set<WishId>();
  const wholeDecks = new Set<DeckId>();
  const pockets = new Set<string>();
  const place = (location: Location) => {
    switch (location.kind) {
      case "unfiled":
      case "from-trade":
        return;
      case "binder":
        binders.add(location.binderId);
        pockets.add(pocketKey(location) ?? "");
        return;
      case "box":
        boxes.add(location.boxId);
        return;
      case "deck":
        decks.add(location.deckId);
        return;
    }
  };
  for (const event of events) {
    switch (event.type) {
      case "copy.added":
        copies.add(event.copyId);
        place(event.to);
        break;
      case "binder.created":
      case "binder.marked":
      case "binder.scheme-set":
      case "binder.shared":
        binders.add(event.binderId);
        break;
      case "box.created":
      case "box.scheme-set":
        boxes.add(event.boxId);
        break;
      case "deck.created":
      case "deck.line.added":
      case "deck.line.removed":
      case "deck.proxy.added":
      case "deck.proxy.removed":
      case "deck.became-list":
      case "deck.became-built":
      case "deck.face-chosen":
      case "deck.token.linked":
      case "deck.token.unlinked":
      case "deck.bracket.targeted":
      case "deck.described":
      case "deck.roles-set":
      case "deck.shared":
      case "deck.highlights-set":
      case "deck.card-role-set":
      case "deck.role-targeted":
        decks.add(event.deckId);
        break;
      case "deck.format-changed":
      case "deck.deleted":
        decks.add(event.deckId);
        wholeDecks.add(event.deckId);
        break;
      case "wish.added":
      case "wish.changed":
      case "wish.removed":
        wishes.add(event.wishId);
        break;
      case "intake.destination-chosen":
        if (event.to.kind === "binder") binders.add(event.to.binderId);
        if (event.to.kind === "box") boxes.add(event.to.boxId);
        break;
      // A setting: it reads no copy and no place.
      case "prices.source-chosen":
        break;
      case "copy.moved":
        copies.add(event.copyId);
        place(event.from);
        place(event.to);
        break;
      case "copies.swapped":
        copies.add(event.a);
        copies.add(event.b);
        place(event.aFrom);
        place(event.bFrom);
        break;
      case "copy.removed":
        copies.add(event.copyId);
        place(event.from);
        break;
      case "copy.restored":
        copies.add(event.copyId);
        place(event.to);
        break;
      case "copy.edited":
      case "copy.marked":
        copies.add(event.copyId);
        break;
      case "trade.made":
        for (const given of event.gave) {
          copies.add(given.copyId);
          place(given.from);
        }
        for (const got of event.received) {
          copies.add(got.copyId);
          if (got.to) place(got.to);
        }
        break;
      case "trade.undone":
        for (const given of event.gave) {
          copies.add(given.copyId);
          place(given.to);
        }
        for (const copyId of event.received) copies.add(copyId);
        break;
    }
  }
  return { copies, binders, boxes, decks, wishes, wholeDecks, pockets };
}

/** The rows a collection is kept as: every copy, binder, box and deck (or some of them). */
export interface CollectionRows {
  readonly copies: Iterable<CopyState>;
  readonly binders: Iterable<BinderState>;
  readonly boxes: Iterable<BoxState>;
  readonly decks: Iterable<DeckState>;
  readonly wishes: Iterable<WishState>;
}

/**
 * A collection from stored rows, with its pocket index. `applied` starts
 * empty: whoever stores the rows also keeps which events it already has. So do
 * the destinations of new cards: no rule depends on them, so no row keeps them.
 */
export function collectionOf(rows: CollectionRows): CollectionState {
  const copies = new Map<CopyId, CopyState>();
  const pockets = new Map<string, CopyId>();
  for (const copy of rows.copies) {
    copies.set(copy.id, copy);
    const key = heldPocket(copy);
    if (key !== null) pockets.set(key, copy.id);
  }
  return {
    ...emptyCollection,
    copies,
    pockets,
    binders: new Map([...rows.binders].map((binder) => [binder.id, binder])),
    boxes: new Map([...rows.boxes].map((box) => [box.id, box])),
    decks: new Map([...rows.decks].map((deck) => [deck.id, deck])),
    wishes: new Map([...rows.wishes].map((wish) => [wish.id, wish])),
  };
}

/**
 * The copies and places that are new or different in `after`. Applying an
 * event replaces exactly the entries it changes, so comparing by identity is
 * enough. Nothing is ever removed: copies leave the collection by events, and
 * a deleted deck stays as one marked deleted.
 */
export function changedSince(before: CollectionState, after: CollectionState): CollectionRows {
  const changed = <K, V>(was: ReadonlyMap<K, V>, now: ReadonlyMap<K, V>) =>
    [...now].filter(([key, value]) => was.get(key) !== value).map(([, value]) => value);
  return {
    copies: changed(before.copies, after.copies),
    binders: changed(before.binders, after.binders),
    boxes: changed(before.boxes, after.boxes),
    decks: changed(before.decks, after.decks),
    wishes: changed(before.wishes, after.wishes),
  };
}
