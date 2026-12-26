import type { BinderId, BoxId, DeckId } from "@mtg/protocol";
import { useVault } from "../../vault-context.tsx";

interface Place<Id> {
  readonly id: Id;
  readonly name: string;
  /** How many cards it holds; of a list deck, out of how many it lists ("91/100"). */
  readonly count: string;
}

/** Every deck, binder and box with how many cards are in it, for the lists that lead to them. */
export function usePlaces(): {
  decks: Place<DeckId>[];
  binders: Place<BinderId>[];
  boxes: Place<BoxId>[];
} {
  const { vault } = useVault();
  const held = new Map<string, number>();
  for (const { location } of vault.copies()) {
    // Cards beside a deck are not part of its count.
    if (location.kind === "deck" && location.part === "side") continue;
    const id =
      location.kind === "deck"
        ? location.deckId
        : location.kind === "binder"
          ? location.binderId
          : location.kind === "box"
            ? location.boxId
            : null;
    if (id !== null) held.set(id, (held.get(id) ?? 0) + 1);
  }
  const counted = <Id extends string>(places: readonly { id: Id; name: string }[]) =>
    places.map(({ id, name }) => ({ id, name, count: String(held.get(id) ?? 0) }));
  return {
    decks: vault.decks().map(({ id, name, deckKind, lines, proxies }) => {
      const real = held.get(id) ?? 0;
      const played = (all: typeof lines) =>
        all.filter((line) => line.part !== "side").reduce((sum, line) => sum + line.count, 0);
      const listed = played(lines);
      const there = real + played(proxies);
      return {
        id,
        name,
        count:
          deckKind === "list"
            ? // A real copy may have taken a proxy's place on the list.
              `${Math.min(there, Math.max(real, listed))}/${Math.max(real, listed)}`
            : `${there}`,
      };
    }),
    binders: counted(vault.binders()),
    boxes: counted(vault.boxes()),
  };
}
