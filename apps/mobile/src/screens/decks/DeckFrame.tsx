import type { CardRules } from "@mtg/protocol";
import { manaCurve } from "@mtg/core";
import type { DeckState } from "@mtg/core";
import { useState } from "react";
import type { ReactNode } from "react";
import { Pressable, StyleSheet, Text, View, useWindowDimensions } from "react-native";
import { WIDE, colors, fonts } from "../../theme.ts";
import { Heading, Muted } from "../places/ui.tsx";
import { useDeckSummary } from "./use-deck-summary.ts";

/** One of a deck's figures; `wanted` marks what is still to do. */
export interface Figure {
  readonly label: string;
  readonly value: number;
  readonly wanted?: boolean;
}

type Tab = "cards" | "get" | "add" | "more";

/**
 * The deck screen both kinds of deck share (tracer D3, canvas "Deck builder"):
 * its face on its colours, its figures and mana curve, then its parts, as tabs
 * on a phone and as three columns on a wide window.
 */
export function DeckFrame(props: {
  deck: DeckState;
  /** The commander or picked face, with what can be done to it. */
  face: ReactNode;
  counter: string;
  tooLarge: boolean;
  figures: readonly Figure[];
  /** Every card that is played, slots included; undefined for one the device has no facts on. */
  played: readonly (CardRules | undefined)[];
  /** What the user should know first: an error, cards not checked yet. */
  notices: ReactNode;
  cards: ReactNode;
  /** What is still to fetch, for a list deck. */
  get?: { readonly count: number; readonly content: ReactNode };
  add: ReactNode;
  /** Export, format, taking apart and deleting. */
  more: ReactNode;
}) {
  const { deck, get } = props;
  const wide = useWindowDimensions().width >= WIDE;
  const [tab, setTab] = useState<Tab>("cards");
  const { colours } = useDeckSummary(deck);
  const hero = (
    <View style={[styles.hero, { backgroundColor: TINTS[colours[0] ?? ""] ?? colors.surface }]}>
      {props.face}
      <Text style={[styles.counter, props.tooLarge && styles.tooLarge]}>{props.counter}</Text>
    </View>
  );
  const figures = <Figures figures={props.figures} />;
  const curve = <Curve played={props.played} />;

  if (wide)
    return (
      <>
        {hero}
        {props.notices}
        <View style={styles.columns}>
          <View role="group" aria-label="Add cards to the deck" style={styles.beside}>
            <Heading>Add cards</Heading>
            {props.add}
          </View>
          <View role="group" aria-label="Cards in the deck" style={styles.middle}>
            {props.cards}
          </View>
          <View role="group" aria-label="About the deck" style={styles.beside}>
            {figures}
            {curve}
            {get?.content}
            {props.more}
          </View>
        </View>
      </>
    );

  const tabs: { id: Tab; label: string; content: ReactNode }[] = [
    { id: "cards", label: "Cards", content: props.cards },
    ...(get ? [{ id: "get" as const, label: `To get · ${get.count}`, content: get.content }] : []),
    { id: "add", label: "Add", content: props.add },
    { id: "more", label: "More", content: props.more },
  ];
  const open = tabs.find(({ id }) => id === tab) ?? tabs[0];
  return (
    <>
      {hero}
      {props.notices}
      {figures}
      {curve}
      <View role="tablist" aria-label="Deck view" style={styles.tabs}>
        {tabs.map(({ id, label }) => {
          const chosen = id === open?.id;
          return (
            <Pressable
              key={id}
              role="tab"
              aria-selected={chosen}
              onPress={() => setTab(id)}
              style={[styles.tab, chosen && styles.chosen]}
            >
              <Text style={[styles.tabText, chosen && styles.chosenText]}>{label}</Text>
            </Pressable>
          );
        })}
      </View>
      <View style={styles.part}>{open?.content}</View>
    </>
  );
}

function Figures({ figures }: { figures: readonly Figure[] }) {
  return (
    <View role="group" aria-label="The deck in figures" style={styles.figures}>
      {figures.map(({ label, value, wanted }) => (
        <View key={label} style={[styles.figure, wanted && styles.wanted]}>
          <Text style={[styles.value, wanted && styles.wantedText]}>{value}</Text>
          <Text style={[styles.label, wanted && styles.wantedText]}>{label}</Text>
        </View>
      ))}
    </View>
  );
}

/** Room for the tallest bar, in pixels. */
const BAR = 56;

function Curve({ played }: { played: readonly (CardRules | undefined)[] }) {
  const { bars, average, lands } = manaCurve(played);
  if (average === null) return null;
  const tallest = Math.max(...bars.map(({ count }) => count));
  const said = bars.filter(({ count }) => count > 0).map((bar) => `${bar.count} at ${bar.group}`);
  const landsText = `${lands} ${lands === 1 ? "land" : "lands"}`;
  return (
    <View style={styles.curve}>
      <View style={styles.curveHead}>
        <Text role="heading" aria-level={2} style={styles.curveTitle}>
          Mana curve
        </Text>
        <Muted>{`avg ${average.toFixed(1)} · ${landsText}`}</Muted>
      </View>
      <View role="img" aria-label={`Spells by mana value: ${said.join(", ")}`} style={styles.bars}>
        {bars.map(({ group, count }) => (
          <View key={group} style={styles.barColumn}>
            <Text style={styles.small}>{count === 0 ? "" : count}</Text>
            <View style={[styles.bar, { height: Math.round((count / tallest) * BAR) }]} />
            <Text style={styles.small}>{group}</Text>
          </View>
        ))}
      </View>
    </View>
  );
}

/** Dark grounds for the face, by the commander's first colour, as the canvas tints Azula's red. */
const TINTS: Readonly<Record<string, string>> = {
  W: "#37321F",
  U: "#17273D",
  B: "#2A2430",
  R: "#3A1D18",
  G: "#182E21",
};

const styles = StyleSheet.create({
  hero: { gap: 10, padding: 16, borderRadius: 16 },
  counter: { fontFamily: fonts.bodyMedium, fontSize: 13, color: colors.text },
  tooLarge: { color: colors.danger },
  columns: { flexDirection: "row", flexWrap: "wrap", alignItems: "flex-start", gap: 24 },
  beside: { flexGrow: 1, flexShrink: 1, flexBasis: 260, minWidth: 0, gap: 12 },
  middle: { flexGrow: 3, flexShrink: 1, flexBasis: 360, minWidth: 0, gap: 10 },
  part: { gap: 10 },
  figures: { flexDirection: "row", gap: 8 },
  figure: { flex: 1, gap: 2, padding: 10, borderRadius: 12, backgroundColor: colors.surface },
  wanted: { backgroundColor: "#2A2213", borderWidth: 1, borderColor: colors.accent },
  value: { fontFamily: fonts.display, fontSize: 20, color: colors.text },
  label: { fontFamily: fonts.body, fontSize: 12, color: colors.muted },
  wantedText: { color: colors.accent },
  curve: { gap: 8, padding: 12, borderRadius: 14, backgroundColor: colors.surface },
  curveHead: { flexDirection: "row", justifyContent: "space-between", alignItems: "center" },
  curveTitle: { fontFamily: fonts.bodySemibold, fontSize: 13, color: colors.text },
  bars: { flexDirection: "row", alignItems: "flex-end", gap: 6 },
  barColumn: { flex: 1, alignItems: "center", gap: 3 },
  bar: {
    width: "100%",
    borderTopLeftRadius: 4,
    borderTopRightRadius: 4,
    backgroundColor: colors.accent,
  },
  small: { fontFamily: fonts.body, fontSize: 11, color: colors.muted },
  tabs: { flexDirection: "row", gap: 18, borderBottomWidth: 1, borderColor: colors.border },
  tab: { minHeight: 44, minWidth: 44, justifyContent: "center", alignItems: "center" },
  chosen: { borderBottomWidth: 2, borderColor: colors.accent },
  tabText: { fontFamily: fonts.body, fontSize: 14, color: colors.muted },
  chosenText: { fontFamily: fonts.bodySemibold, color: colors.text },
});
