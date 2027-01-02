/**
 * Where every copy of an account is, kept in the `copies`, `places` and
 * `collections` tables so `events.push` can check new events with core's
 * collection rules (tracer 5b, A7) without replaying the whole log.
 */
import { changedSince, collectionOf, footprint, heldPocket, replay } from "@mtg/core";
import type {
  BinderState,
  BoxState,
  CollectionRows,
  CollectionState,
  CopyState,
  DeckState,
  Footprint,
  SkippedEvent,
  WishState,
} from "@mtg/core";
import { STORED_COLLECTION_VERSION, StoredCopy, StoredPlace, VaultEvent } from "@mtg/protocol";
import type { Id } from "../_generated/dataModel";
import type { MutationCtx } from "../_generated/server";

type Owner = Id<"users">;

/**
 * Applies `events` (new to the account, in push order) to its collection and
 * stores what changed. Returns the events that break a rule there; they must
 * not be stored. The caller stores the rest in the same mutation.
 */
export async function applyToCollection(
  ctx: MutationCtx,
  ownerId: Owner,
  events: readonly VaultEvent[],
): Promise<SkippedEvent[]> {
  await rebuildIfOutdated(ctx, ownerId);
  const before = await load(ctx, ownerId, footprint(events));
  const { state, skipped } = replay(events, before);
  await save(ctx, ownerId, changedSince(before, state));
  return skipped;
}

/**
 * The rows are derived from the log, so a missing or older version is
 * rebuilt from it rather than migrated (rule 7). Runs once per account and
 * version: for accounts that synced before tracer 5b, or after a bump.
 */
async function rebuildIfOutdated(ctx: MutationCtx, ownerId: Owner): Promise<void> {
  const marker = await ctx.db
    .query("collections")
    .withIndex("by_owner", (q) => q.eq("ownerId", ownerId))
    .unique();
  if (marker?.schemaVersion === STORED_COLLECTION_VERSION) return;

  const stale = [
    ...(await ctx.db
      .query("copies")
      .withIndex("by_owner_copy", (q) => q.eq("ownerId", ownerId))
      .collect()),
    ...(await ctx.db
      .query("places")
      .withIndex("by_owner_place", (q) => q.eq("ownerId", ownerId))
      .collect()),
  ];
  for (const row of stale) await ctx.db.delete(row._id);
  const log = await ctx.db
    .query("events")
    .withIndex("by_owner_seq", (q) => q.eq("ownerId", ownerId))
    .collect();
  // Events stored before the server checked them can include a stale move;
  // it is skipped here exactly as every device skips it.
  const { state } = replay(log.map((row) => VaultEvent.parse(JSON.parse(row.body))));
  await save(ctx, ownerId, {
    copies: state.copies.values(),
    binders: state.binders.values(),
    boxes: state.boxes.values(),
    decks: state.decks.values(),
    wishes: state.wishes.values(),
  });

  if (marker) await ctx.db.patch(marker._id, { schemaVersion: STORED_COLLECTION_VERSION });
  else await ctx.db.insert("collections", { ownerId, schemaVersion: STORED_COLLECTION_VERSION });
}

/** The part of the collection the events read: their copies, places and target pockets' occupants. */
async function load(ctx: MutationCtx, ownerId: Owner, need: Footprint): Promise<CollectionState> {
  const copies = new Map<string, CopyState>();
  for (const copyId of need.copies) {
    const row = await ctx.db
      .query("copies")
      .withIndex("by_owner_copy", (q) => q.eq("ownerId", ownerId).eq("copyId", copyId))
      .unique();
    if (row) copies.set(copyId, toCopy(row.body));
  }
  for (const pocket of need.pockets) {
    const row = await ctx.db
      .query("copies")
      .withIndex("by_owner_pocket", (q) => q.eq("ownerId", ownerId).eq("pocket", pocket))
      .unique();
    if (row) {
      const copy = toCopy(row.body);
      copies.set(copy.id, copy);
    }
  }
  for (const deck of need.wholeDecks) {
    const rows = await ctx.db
      .query("copies")
      .withIndex("by_owner_deck", (q) => q.eq("ownerId", ownerId).eq("deck", deck))
      .collect();
    for (const row of rows) {
      const copy = toCopy(row.body);
      copies.set(copy.id, copy);
    }
  }
  const binders: BinderState[] = [];
  const boxes: BoxState[] = [];
  const decks: DeckState[] = [];
  const wishes: WishState[] = [];
  for (const placeId of [...need.binders, ...need.boxes, ...need.decks, ...need.wishes]) {
    const row = await ctx.db
      .query("places")
      .withIndex("by_owner_place", (q) => q.eq("ownerId", ownerId).eq("placeId", placeId))
      .unique();
    if (!row) continue;
    // Data read from storage is parsed like any other boundary input (rule 6).
    const place = StoredPlace.parse(JSON.parse(row.body));
    if (place.kind === "binder") {
      const { id, name, forTrade, scheme, public: shared } = place;
      binders.push({ id, name, forTrade, scheme, public: shared });
    } else if (place.kind === "deck") {
      decks.push(toDeck(place));
    } else if (place.kind === "wish") {
      const { id, oracleId, target, count, priority, minCondition, decks: wantedBy } = place;
      const { removed } = place;
      wishes.push({
        id,
        oracleId,
        target,
        count,
        priority,
        minCondition,
        decks: wantedBy,
        removed,
      });
    } else {
      const { id, name, sections, scheme } = place;
      boxes.push({ id, name, sections, scheme });
    }
  }
  return collectionOf({ copies: copies.values(), binders, boxes, decks, wishes });
}

/** A stored deck row as core's deck. */
export function toDeck(place: Extract<StoredPlace, { kind: "deck" }>): DeckState {
  const { id, name, format, deckKind, lines, proxies, face, tokens, bracket, deleted } = place;
  const { description, roles, public: shared, highlights, cardRoles, roleTargets } = place;
  return {
    id,
    name,
    format,
    deckKind,
    lines,
    proxies,
    face,
    tokens,
    bracket,
    description,
    roles,
    public: shared,
    highlights,
    cardRoles,
    roleTargets,
    deleted,
  };
}

/** A stored copy row's body as core's copy (rule 6: parsed like any other boundary input). */
export function toCopy(body: string): CopyState {
  const { id, printingId, attributes, location, cameFrom, gone, receivedIn, details, marks } =
    StoredCopy.parse(JSON.parse(body));
  return { id, printingId, attributes, location, cameFrom, gone, receivedIn, details, marks };
}

/** Writes new and changed copies and places (nothing is ever removed). */
async function save(ctx: MutationCtx, ownerId: Owner, rows: CollectionRows): Promise<void> {
  for (const copy of rows.copies) {
    const body = JSON.stringify(StoredCopy.parse({ schemaVersion: 1, ...copy }));
    // A copy that left the collection holds no pocket (mtg-i1y.39).
    const pocket = heldPocket(copy);
    const deck = !copy.gone && copy.location.kind === "deck" ? copy.location.deckId : null;
    const row = await ctx.db
      .query("copies")
      .withIndex("by_owner_copy", (q) => q.eq("ownerId", ownerId).eq("copyId", copy.id))
      .unique();
    if (row) await ctx.db.patch(row._id, { pocket, deck, body });
    else await ctx.db.insert("copies", { ownerId, copyId: copy.id, pocket, deck, body });
  }
  const places = [
    ...[...rows.binders].map((binder) => ({ kind: "binder" as const, ...binder })),
    ...[...rows.boxes].map((box) => ({ kind: "box" as const, ...box })),
    ...[...rows.decks].map((deck) => ({ kind: "deck" as const, ...deck })),
    ...[...rows.wishes].map((wish) => ({ kind: "wish" as const, ...wish })),
  ];
  for (const place of places) {
    const body = JSON.stringify(StoredPlace.parse({ schemaVersion: 1, ...place }));
    const row = await ctx.db
      .query("places")
      .withIndex("by_owner_place", (q) => q.eq("ownerId", ownerId).eq("placeId", place.id))
      .unique();
    if (row) await ctx.db.patch(row._id, { body });
    else await ctx.db.insert("places", { ownerId, placeId: place.id, body });
  }
}
