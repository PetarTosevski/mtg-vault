import type { DeckState } from "@mtg/core";
import type { PrintingId } from "@mtg/protocol";
import { useState } from "react";
import { StyleSheet, Text, View } from "react-native";
import { CardImage } from "../../card-image.tsx";
import { colors, fonts } from "../../theme.ts";
import { useCardNames } from "../../use-card-names.ts";
import { useVault } from "../../vault-context.tsx";
import { Button, Muted, Row } from "../places/ui.tsx";
import { CardRow } from "./CardRow.tsx";
import { hasSlots } from "./formats.ts";
import { useDeckFace } from "./use-deck-face.ts";

/**
 * The face of a deck without a commander: any card in it, picked by the user
 * (tracer 8h, mtg-i1y.33). In a format with slots the cards in them are the
 * face, so only a companion shows here.
 */
export function DeckFace({ deck }: { deck: DeckState }) {
  const { run } = useVault();
  const { face, companions, choices } = useDeckFace(deck);
  // Listed cards the user does not own can be the face too, so names come from the card list.
  const nameOf = useCardNames([...choices, ...companions, ...(face ? [face] : [])]);
  const [choosing, setChoosing] = useState(false);
  const slotted = hasSlots(deck.format);
  if (slotted && companions.length === 0) return null;

  const pick = (id: PrintingId | null) => {
    setChoosing(false);
    void run((vault) => vault.chooseFace(deck.id, id));
  };

  return (
    <View style={styles.area}>
      <View style={styles.cards}>
        {!slotted && face ? (
          <View style={styles.face}>
            <CardImage id={face} width={120} />
            <Text style={styles.name}>{nameOf(face)}</Text>
          </View>
        ) : null}
        {companions.map((id) => (
          <View key={id} style={styles.companion}>
            <CardImage id={id} width={72} />
            <Muted>{`Companion: ${nameOf(id)}`}</Muted>
          </View>
        ))}
      </View>
      {!slotted && choices.length > 0 ? (
        <Row>
          <Button
            label={face ? "Change the face" : "Choose a face"}
            name={`${face ? "Change" : "Choose"} the face of ${deck.name}`}
            expanded={choosing}
            onPress={() => setChoosing(!choosing)}
          />
          {face ? (
            <Button
              label="No face"
              name={`Show no face for ${deck.name}`}
              onPress={() => pick(null)}
            />
          ) : null}
        </Row>
      ) : null}
      {choosing && !slotted ? (
        <View role="group" aria-label={`Cards for the face of ${deck.name}`} style={styles.menu}>
          {[...choices]
            .sort((a, b) => nameOf(a).localeCompare(nameOf(b)))
            .map((id) => (
              <CardRow key={id} id={id} name={nameOf(id)} count={1}>
                <Button
                  label="Use"
                  name={`Use ${nameOf(id)} as the face of ${deck.name}`}
                  onPress={() => pick(id)}
                />
              </CardRow>
            ))}
        </View>
      ) : null}
    </View>
  );
}

const styles = StyleSheet.create({
  area: { gap: 8 },
  cards: { flexDirection: "row", flexWrap: "wrap", alignItems: "flex-end", gap: 14 },
  face: { gap: 6, maxWidth: 160 },
  companion: { gap: 6, maxWidth: 120 },
  name: { fontFamily: fonts.bodyMedium, fontSize: 14, color: colors.text },
  menu: { gap: 6, padding: 10, borderRadius: 12, borderWidth: 1, borderColor: colors.border },
});
