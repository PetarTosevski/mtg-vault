import type { CopyId, EventId, Location, Removal, VaultEvent } from "@mtg/protocol";

/*
 * One copy's story (tracer H1, decisions mtg-i1y.7, .100): when it came into
 * the collection, every place it has been since, and when it left or came
 * back. Read from the log, never stored (rule 8, D4).
 */

/** One step of a copy's story: `id` is its event's (one step per event), `at` when it happened. */
export type CopyStep = { readonly id: EventId } & (
  | {
      readonly kind: "came";
      readonly at: string;
      readonly to: Location;
      /** Added by the user (search, import), or received in a trade. */
      readonly how: "added" | "trade";
    }
  | { readonly kind: "moved"; readonly at: string; readonly from: Location; readonly to: Location }
  | {
      readonly kind: "left";
      readonly at: string;
      readonly from: Location;
      /** Why it left; "trade-undone" for a card received in a trade that was then undone. */
      readonly why: Removal | { readonly kind: "traded" } | { readonly kind: "trade-undone" };
    }
  | { readonly kind: "back"; readonly at: string; readonly to: Location }
);

/**
 * A copy's steps, oldest first, from the events that count: `skipped` are the
 * ones this device could not apply (`Vault.skippedEvents`), which never
 * happened to the copy.
 */
export function copyHistory(
  events: Iterable<VaultEvent>,
  copyId: CopyId,
  skipped: ReadonlySet<EventId> = new Set(),
): CopyStep[] {
  const steps: CopyStep[] = [];
  /** Where the copy is as the story goes; null while it is out of the collection. */
  let place: Location | null = null;
  const seen = new Set<EventId>();
  for (const event of events) {
    if (skipped.has(event.id) || seen.has(event.id)) continue;
    seen.add(event.id);
    const { id, at } = event;
    const move = (to: Location) => {
      if (place) steps.push({ id, kind: "moved", at, from: place, to });
      place = to;
    };
    switch (event.type) {
      case "copy.added":
        if (event.copyId !== copyId) break;
        steps.push({ id, kind: "came", at, to: event.to, how: "added" });
        place = event.to;
        break;
      case "copy.moved":
        if (event.copyId === copyId) move(event.to);
        break;
      case "copies.swapped":
        if (event.a === copyId) move(event.bFrom);
        else if (event.b === copyId) move(event.aFrom);
        break;
      case "copy.removed":
        if (event.copyId !== copyId) break;
        steps.push({ id, kind: "left", at, from: event.from, why: event.removal });
        place = null;
        break;
      case "copy.restored":
        if (event.copyId !== copyId) break;
        steps.push({ id, kind: "back", at, to: event.to });
        place = event.to;
        break;
      case "trade.made": {
        const given = event.gave.find((card) => card.copyId === copyId);
        const received = event.received.find((card) => card.copyId === copyId);
        if (given) {
          steps.push({ id, kind: "left", at, from: given.from, why: { kind: "traded" } });
          place = null;
        } else if (received) {
          const to = received.to ?? { kind: "from-trade" };
          steps.push({ id, kind: "came", at, to, how: "trade" });
          place = to;
        }
        break;
      }
      case "trade.undone": {
        const given = event.gave.find((card) => card.copyId === copyId);
        if (given) {
          steps.push({ id, kind: "back", at, to: given.to });
          place = given.to;
        } else if (event.received.includes(copyId) && place) {
          steps.push({ id, kind: "left", at, from: place, why: { kind: "trade-undone" } });
          place = null;
        }
        break;
      }
      // What never changes where a copy is. Named one by one, so a new event has to choose.
      case "binder.created":
      case "binder.marked":
      case "binder.scheme-set":
      case "binder.shared":
      case "box.created":
      case "box.scheme-set":
      case "copy.edited":
      case "copy.marked":
      case "deck.became-built":
      case "deck.became-list":
      case "deck.created":
      case "deck.deleted":
      case "deck.face-chosen":
      case "deck.format-changed":
      case "deck.line.added":
      case "deck.line.removed":
      case "deck.proxy.added":
      case "deck.proxy.removed":
      case "deck.token.linked":
      case "deck.token.unlinked":
      case "deck.bracket.targeted":
      case "deck.described":
      case "deck.roles-set":
      case "deck.shared":
      case "deck.highlights-set":
      case "deck.card-role-set":
      case "deck.role-targeted":
      case "intake.destination-chosen":
      case "prices.source-chosen":
      case "wish.added":
      case "wish.changed":
      case "wish.removed":
        break;
    }
  }
  return steps;
}
