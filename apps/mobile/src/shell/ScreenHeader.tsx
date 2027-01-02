import type { Href } from "expo-router";
import type { ReactNode } from "react";
import { StyleSheet, Text, View, useWindowDimensions } from "react-native";
import { WIDE, colors, fonts } from "../theme.ts";
import { BoxLink } from "./BoxLink.tsx";
import { Icon } from "./icons.tsx";

/** A screen's title, with a way back where the tab bar alone would not say where one is. */
export function ScreenHeader(props: {
  title: string;
  /** The small line above the title, or below it for a place. */
  eyebrow?: string;
  detail?: string;
  back?: { href: Href; name: string };
  children?: ReactNode;
}) {
  const wide = useWindowDimensions().width >= WIDE;
  return (
    <View style={styles.header}>
      {/* The sidebar is the way back on a wide window. */}
      {props.back && !wide ? (
        <BoxLink href={props.back.href} name={props.back.name} style={styles.back}>
          <View style={styles.backInner}>
            <Icon name="back" color={colors.text} />
          </View>
        </BoxLink>
      ) : null}
      <View style={styles.text}>
        {props.eyebrow ? <Text style={styles.eyebrow}>{props.eyebrow}</Text> : null}
        <Text role="heading" aria-level={1} style={styles.title}>
          {props.title}
        </Text>
        {props.detail ? <Text style={styles.detail}>{props.detail}</Text> : null}
      </View>
      {props.children}
    </View>
  );
}

const styles = StyleSheet.create({
  header: { flexDirection: "row", alignItems: "center", gap: 8 },
  text: { flex: 1, gap: 2 },
  back: { width: 44, height: 44, marginLeft: -10 },
  backInner: { width: 44, height: 44, alignItems: "center", justifyContent: "center" },
  eyebrow: {
    fontFamily: fonts.body,
    fontSize: 12,
    letterSpacing: 1.4,
    textTransform: "uppercase",
    color: colors.muted,
  },
  title: { fontFamily: fonts.display, fontSize: 28, color: colors.text },
  detail: { fontFamily: fonts.body, fontSize: 12, color: colors.muted },
});
