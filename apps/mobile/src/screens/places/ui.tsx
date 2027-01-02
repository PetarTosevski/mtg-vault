// Small building blocks shared by the places screens (Night Vault look).
import type { ReactNode } from "react";
import { Pressable, StyleSheet, Text, TextInput, View } from "react-native";
import { useSteadyPress } from "../../steady-press";
import { colors, fonts } from "../../theme.ts";

export function Panel({ children }: { children: ReactNode }) {
  return <View style={styles.panel}>{children}</View>;
}

export function Heading({ children }: { children: string }) {
  return (
    <Text role="heading" aria-level={2} style={styles.heading}>
      {children}
    </Text>
  );
}

export function Muted({ children }: { children: ReactNode }) {
  return <Text style={styles.muted}>{children}</Text>;
}

export function Button(props: {
  label: string;
  onPress: () => void;
  /** The accessible name when it differs from the label (e.g. "Move Sol Ring"). */
  name?: string;
  kind?: "primary" | "plain" | "danger";
  selected?: boolean;
  disabled?: boolean;
  /** For a button that opens something in place: whether it is open. */
  expanded?: boolean;
  /** Marks after the label, as a cost; the name says what they show. */
  marks?: ReactNode;
}) {
  const kind = props.kind ?? "plain";
  const steady = useSteadyPress(props.onPress, !!props.disabled);
  return (
    <Pressable
      ref={steady}
      role="button"
      accessibilityLabel={props.name ?? props.label}
      accessibilityState={{ selected: !!props.selected, disabled: !!props.disabled }}
      {...(props.expanded === undefined ? {} : { "aria-expanded": props.expanded })}
      // The web drops `selected` for a button (mtg-e3t.59): one of several options says it there too.
      {...(props.selected === undefined ? {} : { "aria-pressed": props.selected })}
      disabled={props.disabled}
      onPress={props.onPress}
      style={[
        styles.button,
        kind === "primary" && styles.primary,
        kind === "danger" && styles.danger,
        props.selected && styles.selected,
        props.disabled && styles.dimmed,
        props.marks ? styles.marked : null,
      ]}
    >
      <Text
        style={[
          styles.buttonText,
          kind === "primary" && styles.primaryText,
          kind === "danger" && styles.dangerText,
        ]}
      >
        {props.label}
      </Text>
      {props.marks}
    </Pressable>
  );
}

export function Field(props: {
  label: string;
  value: string;
  onChange: (text: string) => void;
  placeholder?: string;
  /** Room for several lines, such as a pasted list. */
  multiline?: boolean;
  /** The most characters it takes. */
  maxLength?: number;
  /** For a whole number: a phone shows its number keys. */
  numeric?: boolean;
}) {
  return (
    <TextInput
      accessibilityLabel={props.label}
      placeholder={props.placeholder ?? props.label}
      placeholderTextColor={colors.muted}
      value={props.value}
      onChangeText={props.onChange}
      multiline={props.multiline}
      maxLength={props.maxLength}
      inputMode={props.numeric ? "numeric" : "text"}
      style={[styles.input, props.multiline && styles.lines]}
    />
  );
}

export function Row({ children }: { children: ReactNode }) {
  return <View style={styles.row}>{children}</View>;
}

export function ErrorText({ children }: { children: string | null }) {
  return children ? (
    <Text role="alert" style={styles.error}>
      {children}
    </Text>
  ) : null;
}

const styles = StyleSheet.create({
  panel: {
    padding: 14,
    gap: 10,
    borderRadius: 16,
    backgroundColor: colors.surface,
    borderWidth: 1,
    borderColor: colors.border,
  },
  heading: { fontFamily: fonts.display, fontSize: 20, color: colors.text },
  muted: { fontFamily: fonts.body, fontSize: 13, color: colors.muted },
  row: { flexDirection: "row", flexWrap: "wrap", gap: 8, alignItems: "center" },
  marked: { flexDirection: "row", alignItems: "center", gap: 6 },
  // A long label wraps instead of running past a phone's screen.
  button: {
    minHeight: 44,
    maxWidth: "100%",
    paddingHorizontal: 14,
    paddingVertical: 4,
    justifyContent: "center",
    borderRadius: 10,
    borderWidth: 1,
    borderColor: colors.border,
  },
  primary: { backgroundColor: colors.accent, borderColor: colors.accent },
  danger: { backgroundColor: colors.danger, borderColor: colors.danger },
  selected: { borderColor: colors.accent, borderWidth: 2 },
  dimmed: { opacity: 0.5 },
  buttonText: { fontFamily: fonts.bodyMedium, fontSize: 14, color: colors.text },
  primaryText: { fontFamily: fonts.bodySemibold, color: colors.onAccent },
  dangerText: { fontFamily: fonts.bodySemibold, color: colors.ground },
  input: {
    height: 44,
    paddingHorizontal: 14,
    borderRadius: 12,
    backgroundColor: colors.ground,
    borderWidth: 1,
    borderColor: colors.border,
    color: colors.text,
    fontFamily: fonts.body,
    fontSize: 14,
  },
  lines: { height: 140, paddingVertical: 12, textAlignVertical: "top" },
  error: { fontFamily: fonts.body, color: colors.danger, fontSize: 13 },
});
