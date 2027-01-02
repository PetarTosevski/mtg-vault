import { MAX_PUBLIC_BINDER_CARDS, PUBLIC_BINDER_VERSION } from "@mtg/protocol";
import type { PublicBinder, PublicBinderCard } from "@mtg/protocol";
import type { BinderState, CopyState } from "./collection.ts";

/**
 * A binder as anyone with its link sees it (decision mtg-i1y.122), from the binder and
 * the collection's copies: its cards in the order of its pages, each with its
 * finish, condition and language. Nothing else of a copy is told: not what was
 * paid for it, its notes or its marks. `by` is the owner's username, when they
 * have one.
 */
export function publicBinder(
  binder: Pick<BinderState, "id" | "name">,
  copies: Iterable<CopyState>,
  by: string | null = null,
): PublicBinder {
  const cards: PublicBinderCard[] = [];
  for (const { gone, location, printingId, attributes } of copies) {
    if (gone || location.kind !== "binder" || location.binderId !== binder.id) continue;
    const { page, row, column } = location;
    const { finish, condition, language } = attributes;
    cards.push({ printingId, finish, condition, language, page, row, column });
  }
  cards.sort((a, b) => a.page - b.page || a.row - b.row || a.column - b.column);
  return {
    schemaVersion: PUBLIC_BINDER_VERSION,
    id: binder.id,
    name: binder.name,
    by,
    cards: cards.slice(0, MAX_PUBLIC_BINDER_CARDS),
    more: cards.length > MAX_PUBLIC_BINDER_CARDS,
  };
}
