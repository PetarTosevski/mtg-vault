import { isVaultError } from "@mtg/core";
import { useState } from "react";
import { StyleSheet, Text, View } from "react-native";
import { colors, fonts } from "../theme.ts";
import { useVault } from "../vault-context.tsx";
import type { Removed } from "./places/CardPanel.tsx";
import { Button, ErrorText, Row } from "./places/ui.tsx";

/**
 * Says what just left the collection and offers Undo (decision mtg-i1y.80):
 * the card goes back where it was, or to Unfiled if its pocket was filled
 * meanwhile. Stays until undone, dismissed or replaced by the next removal.
 */
export function UndoNotice(props: { removed: Removed; onClose: () => void }) {
  const { run } = useVault();
  const [error, setError] = useState<string | null>(null);

  async function undo() {
    setError(null);
    try {
      await run((vault) => vault.undoRemoval(props.removed.copyId));
      props.onClose();
    } catch (e) {
      if (isVaultError(e)) setError(e.message);
      else throw e;
    }
  }

  return (
    <View style={styles.notice}>
      <Text role="status" style={styles.text}>
        {props.removed.text}
      </Text>
      <Row>
        <Button label="Undo" name={`Undo: ${props.removed.text}`} onPress={() => void undo()} />
        <Button label="OK" name="Dismiss the notice" onPress={props.onClose} />
      </Row>
      <ErrorText>{error}</ErrorText>
    </View>
  );
}

const styles = StyleSheet.create({
  notice: {
    padding: 14,
    gap: 8,
    borderRadius: 14,
    backgroundColor: colors.surface,
    borderWidth: 1,
    borderColor: colors.accent,
  },
  text: { fontFamily: fonts.body, color: colors.text, fontSize: 14 },
});
