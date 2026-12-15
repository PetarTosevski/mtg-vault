import { Children } from "react";
import type { ReactNode } from "react";
import type { PrintingId } from "@mtg/protocol";
import { StyleSheet, Text, View } from "react-native";
import { CardImage } from "../../card-image.tsx";
import { colors, fonts } from "../../theme.ts";
import { Muted } from "../places/ui.tsx";

/** A card's row: image, name (×count), what to know about it, and its button (the last child). */
export function CardRow(props: {
  /** The printing whose image shows; none for a card this device does not know. */
  id: PrintingId | undefined;
  name: string;
  count: number;
  detail?: string;
  children: ReactNode;
}) {
  const children = Children.toArray(props.children);
  const action = children.pop();
  return (
    <View style={styles.row}>
      {props.id ? <CardImage id={props.id} /> : null}
      <View style={styles.text}>
        <Text style={styles.name}>
          {props.count > 1 ? `${props.name} ×${props.count}` : props.name}
        </Text>
        {props.detail ? <Muted>{props.detail}</Muted> : null}
        {children}
      </View>
      {action}
    </View>
  );
}

const styles = StyleSheet.create({
  row: { minHeight: 54, flexDirection: "row", alignItems: "center", gap: 10 },
  text: { flex: 1, gap: 2 },
  name: { fontFamily: fonts.bodyMedium, fontSize: 14, color: colors.text },
});
