import type { DeckState } from "@mtg/core";
import { StyleSheet, View } from "react-native";
import { CardImage } from "../../card-image.tsx";
import { useVault } from "../../vault-context.tsx";
import { Button } from "../places/ui.tsx";
import { useDeckFace } from "./use-deck-face.ts";
import { partOf, useListDeck } from "./use-list-deck.ts";

/**
 * A deck in "Your decks": its face (the commander's image, or the
 * card picked, with a companion smaller beside it) and how many cards
 * it has, without those kept beside it. A list deck counts its missing cards too, and shows a missing
 * commander's image (tracer 8c).
 */
export function DeckButton(props: { deck: DeckState; selected: boolean; onPress: () => void }) {
  const { deck } = props;
  const { vault } = useVault();
  const list = useListDeck(deck);
  const inDeck = vault
    .copies()
    .filter((c) => c.location.kind === "deck" && c.location.deckId === deck.id);
  const commanders = inDeck
    .filter((c) => partOf(c) === "commander")
    .map((c) => ({ key: c.id, id: c.printingId }));
  const missing = list.filled.lines.flatMap((line) => {
    const card = list.cardOf(line.oracleId);
    return line.part === "commander" && line.missing > 0 && card
      ? [{ key: `missing:${line.oracleId}`, id: card.id }]
      : [];
  });
  const picked = useDeckFace(deck);
  const face = [
    ...commanders,
    ...missing,
    ...(picked.face ? [{ key: "face", id: picked.face }] : []),
  ];
  const count =
    deck.deckKind === "list"
      ? list.count("main") + list.count("commander") + list.count("signature")
      : inDeck.filter((c) => partOf(c) !== "side").length;
  return (
    <View style={styles.deck}>
      {face.map(({ key, id }) => (
        <CardImage key={key} id={id} />
      ))}
      {picked.companions.map((id) => (
        <CardImage key={id} id={id} width={30} />
      ))}
      <Button
        label={`${deck.name} · ${count}`}
        name={`Open deck ${deck.name}`}
        selected={props.selected}
        onPress={props.onPress}
      />
    </View>
  );
}

const styles = StyleSheet.create({ deck: { flexDirection: "row", alignItems: "center", gap: 6 } });
