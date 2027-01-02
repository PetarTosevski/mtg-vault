import type { DeckState } from "@mtg/core";
import { useLocalSearchParams } from "expo-router";
import { StyleSheet, View } from "react-native";
import { ScreenHeader } from "../../shell/ScreenHeader.tsx";
import { useVault } from "../../vault-context.tsx";
import { Muted } from "../places/ui.tsx";
import { GoldfishTable } from "./GoldfishTable.tsx";
import { useDeckCards, useGoldfish } from "./use-goldfish.ts";

/** Goldfish (decision mtg-i1y.117): a deck played alone, on a table that has the whole screen. */
export function GoldfishScreen() {
  const { vault } = useVault();
  const { id } = useLocalSearchParams<{ id: string }>();
  const deck = vault.decks().find((known) => known.id === id);
  return deck ? <Play deck={deck} /> : <Instead says="This deck is not in the vault." />;
}

function Play({ deck }: { deck: DeckState }) {
  const cards = useDeckCards(deck);
  const goldfish = useGoldfish(deck, cards);
  if (cards?.length === 0)
    return <Instead deck={deck} says="This deck has no cards yet. Add some, then play it here." />;
  if (!cards || !goldfish) return <Instead deck={deck} says="Shuffling…" />;
  return <GoldfishTable deck={deck} cards={cards} goldfish={goldfish} />;
}

/** What is shown while there is no table. */
function Instead({ deck, says }: { deck?: DeckState; says: string }) {
  return (
    <View style={styles.instead}>
      <ScreenHeader
        eyebrow="Goldfish"
        title={deck?.name ?? "No such deck"}
        back={{ href: deck ? `/deck/${deck.id}` : "/", name: "Back to the deck" }}
      />
      <Muted>{says}</Muted>
    </View>
  );
}

const styles = StyleSheet.create({ instead: { padding: 16, gap: 12 } });
