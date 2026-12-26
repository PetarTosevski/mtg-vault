import { COLOUR_GROUPS } from "@mtg/core";
import type { ColourGroup } from "@mtg/core";
import { Link } from "expo-router";
import { Pressable, StyleSheet, Text, View } from "react-native";
import { colors, fonts, manaColors } from "../../theme.ts";

const COLOUR_NAMES: Readonly<Record<ColourGroup, string>> = {
  W: "White",
  U: "Blue",
  B: "Black",
  R: "Red",
  G: "Green",
  M: "Multicolour",
  C: "Colourless",
};

/** The share of each colour as one bar (canvas "By colour"); the chips beside it say the numbers. */
export function ColourBar({ counts }: { counts: ReadonlyMap<ColourGroup, number> }) {
  return (
    <View aria-hidden style={styles.bar}>
      {COLOUR_GROUPS.filter((group) => counts.get(group)).map((group) => (
        <View
          key={group}
          style={{ flexGrow: counts.get(group), backgroundColor: manaColors[group]?.fill }}
        />
      ))}
    </View>
  );
}

const nameOf = (group: ColourGroup, count: number) =>
  `${COLOUR_NAMES[group]}, ${count} ${count === 1 ? "card" : "cards"}`;

/** One link per colour, to all cards of it. */
export function ColourLinks({ counts }: { counts: ReadonlyMap<ColourGroup, number> }) {
  return (
    <View role="group" aria-label="All cards by colour" style={styles.chips}>
      {COLOUR_GROUPS.map((group) => (
        <Link
          key={group}
          href={`/cards?colour=${group}`}
          aria-label={nameOf(group, counts.get(group) ?? 0)}
          style={styles.link}
        >
          <Chip group={group} chosen={false} />
        </Link>
      ))}
    </View>
  );
}

/** Colours to choose from, any number of them (canvas "Desktop · Collection"). */
export function ColourFilter(props: {
  counts: ReadonlyMap<ColourGroup, number>;
  chosen: ReadonlySet<ColourGroup>;
  onChoose: (chosen: ReadonlySet<ColourGroup>) => void;
}) {
  const { counts, chosen } = props;
  const toggle = (group: ColourGroup) => {
    const next = new Set(chosen);
    if (!next.delete(group)) next.add(group);
    props.onChoose(next);
  };
  return (
    <View role="group" aria-label="Filter by colour" style={styles.chips}>
      {COLOUR_GROUPS.map((group) => (
        <Pressable
          key={group}
          role="button"
          aria-label={nameOf(group, counts.get(group) ?? 0)}
          aria-pressed={chosen.has(group)}
          onPress={() => toggle(group)}
          style={styles.press}
        >
          <Chip group={group} chosen={chosen.has(group)} />
        </Pressable>
      ))}
    </View>
  );
}

function Chip({ group, chosen }: { group: ColourGroup; chosen: boolean }) {
  const look = manaColors[group];
  return (
    <View style={[styles.chip, { backgroundColor: look?.fill }, chosen && styles.chosen]}>
      <Text style={[styles.letter, { color: look?.text }]}>{group}</Text>
    </View>
  );
}

const styles = StyleSheet.create({
  bar: { flexDirection: "row", height: 8, gap: 2, borderRadius: 4, overflow: "hidden" },
  chips: { flexDirection: "row", flexWrap: "wrap" },
  // Links are inline text on the web: a flex box centres what is in them.
  link: { display: "flex", width: 44, height: 44, alignItems: "center", justifyContent: "center" },
  press: { width: 44, height: 44, alignItems: "center", justifyContent: "center" },
  chip: {
    width: 36,
    height: 36,
    borderRadius: 18,
    borderWidth: 3,
    borderColor: "transparent",
    alignItems: "center",
    justifyContent: "center",
  },
  chosen: { borderColor: colors.text },
  letter: { fontFamily: fonts.bodySemibold, fontSize: 12 },
});
