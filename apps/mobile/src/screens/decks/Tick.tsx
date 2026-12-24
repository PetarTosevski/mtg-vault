import { Pressable, StyleSheet, Text, View } from "react-native";
import { useSteadyPress } from "../../steady-press";
import { colors, fonts } from "../../theme.ts";

/** A box to tick, at least 44 px to press; `label` shows beside it, `name` is what it is called. */
export function Tick(props: { on: boolean; name: string; label?: string; onPress: () => void }) {
  const steady = useSteadyPress(props.onPress, false);
  return (
    <Pressable
      ref={steady}
      role="checkbox"
      aria-checked={props.on}
      aria-label={props.name}
      onPress={props.onPress}
      style={styles.tick}
    >
      <View style={[styles.box, props.on && styles.boxOn]}>
        {props.on ? <View style={styles.mark} /> : null}
      </View>
      {props.label ? <Text style={styles.label}>{props.label}</Text> : null}
    </Pressable>
  );
}

const styles = StyleSheet.create({
  tick: {
    minWidth: 44,
    flexShrink: 1,
    minHeight: 44,
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "center",
    gap: 8,
  },
  box: {
    width: 24,
    height: 24,
    borderRadius: 6,
    borderWidth: 2,
    borderColor: colors.muted,
    alignItems: "center",
    justifyContent: "center",
  },
  boxOn: { backgroundColor: colors.accent, borderColor: colors.accent },
  // A drawn check mark: axe cannot judge the contrast of a "✓" character.
  mark: {
    width: 7,
    height: 12,
    marginTop: -3,
    borderColor: colors.onAccent,
    borderRightWidth: 2,
    borderBottomWidth: 2,
    transform: [{ rotate: "45deg" }],
  },
  // A long label wraps instead of running past the screen.
  label: { flexShrink: 1, fontFamily: fonts.body, fontSize: 14, color: colors.text },
});
