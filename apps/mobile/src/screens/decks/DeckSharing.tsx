import type { DeckState } from "@mtg/core";
import { publicDeckLink } from "../../site.ts";
import { useVault } from "../../vault-context.tsx";
import { Sharing } from "../shared/Sharing.tsx";

/** Whether a deck is public, and its link (decision mtg-i1y.119). */
export function DeckSharing({ deck }: { deck: DeckState }) {
  const { run } = useVault();
  return (
    <Sharing
      what="deck"
      name={deck.name}
      isPublic={deck.public}
      link={publicDeckLink(deck.id)}
      shows="Anyone with the link sees its name, description, roles and cards, and your username. Never your other cards or what you paid."
      onShare={(isPublic) => void run((vault) => vault.shareDeck(deck.id, isPublic))}
    />
  );
}
