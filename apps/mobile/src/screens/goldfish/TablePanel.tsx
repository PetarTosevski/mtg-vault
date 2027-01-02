import type { ReactNode } from "react";
import { ScrollView, StyleSheet, Text, View } from "react-native";
import { colors, fonts } from "../../theme.ts";
import { Button } from "../places/ui.tsx";

/** What opens over the battlefield: a pile's cards, or the table's other buttons. */
export function TablePanel(props: {
  title: string;
  /** See through while a card is carried out of it, to see where it can go. */
  faded: boolean;
  onClose: () => void;
  children: ReactNode;
}) {
  return (
    <View style={[styles.panel, props.faded && styles.faded]}>
      <View style={styles.head}>
        <Text role="heading" aria-level={2} style={styles.title}>
          {props.title}
        </Text>
        <Button label="Close" name={`Close: ${props.title}`} onPress={props.onClose} />
      </View>
      <ScrollView contentContainerStyle={styles.inside}>{props.children}</ScrollView>
    </View>
  );
}

const styles = StyleSheet.create({
  panel: {
    position: "absolute",
    top: 4,
    bottom: 4,
    left: 4,
    right: 4,
    // Over the hand too, which lies over the battlefield.
    zIndex: 35,
    borderRadius: 12,
    borderWidth: 1,
    borderColor: colors.border,
    backgroundColor: colors.surface,
  },
  faded: { opacity: 0.15 },
  head: { flexDirection: "row", alignItems: "center", padding: 8, gap: 8 },
  title: { flex: 1, color: colors.text, fontFamily: fonts.display, fontSize: 18 },
  inside: { paddingHorizontal: 8, paddingBottom: 12, gap: 10 },
});
