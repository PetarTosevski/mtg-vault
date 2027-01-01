import type { CardRules } from "@mtg/protocol";
import { estimateBracket, manaCurve } from "@mtg/core";
import type { BracketKind, DeckState, Vault } from "@mtg/core";
import { useState } from "react";
import type { ReactNode } from "react";
import { Pressable, StyleSheet, Text, View, useWindowDimensions } from "react-native";
import { CardImage } from "../../card-image.tsx";
import { WIDE, colors, fonts } from "../../theme.ts";
import { Button, Heading, Muted, Row } from "../places/ui.tsx";
import { FORMAT_NAMES } from "./formats.ts";
import { BracketCheck, StripList } from "./Strips.tsx";
import type { Inspect, Inspected, Strip } from "./Strips.tsx";
import { useDeckCombos } from "./use-deck-combos.ts";
import { useDeckSummary } from "./use-deck-summary.ts";

/** One of a deck's figures; `wanted` marks what is still to do. */
export interface Figure {
  readonly label: string;
  readonly value: number;
  readonly wanted?: boolean;
}

type Tab = "cards" | "get" | "add" | "more";

/**
 * The deck screen both kinds of deck share, in one of two modes.
 *
 * The decklist (tracer D3, canvas "Deck builder"): its face on its colours,
 * its figures and mana curve, then its parts, as tabs on a phone and as three
 * columns on a wide window.
 *
 * The builder (tracer G2, decision mtg-i1y.107; canvas "Deck builder v2
 * (Grimoire)"): the book of cards to add and the deck as strips. On a phone
 * the deck sits under the book and opens over it; on a wide window an
 * inspector, the book and the deck stand side by side. A deck opens in the
 * builder until it is full, and either mode is one press away.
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
  /** Its commanders, which are among `played`: some combos need a card to lead the deck. */
  leaders: readonly (CardRules | undefined)[];
  /** What the user should know first: an error, cards not checked yet. */
  notices: ReactNode;
  cards: ReactNode;
  /** What is still to fetch, for a list deck. */
  get?: { readonly count: number; readonly content: ReactNode };
  /** The book of cards to add; given `inspect`, a tap on a card shows it in the inspector. */
  book: (inspect?: Inspect) => ReactNode;
  /** The card being looked at, with the ways to add it or take it out. */
  inspector: (inspected: Inspected | null) => ReactNode;
  /** The other ways to add: proxies, tokens, a search for a slot. */
  add: ReactNode;
  /** Export, format, taking apart and deleting. */
  more: ReactNode;
  /** The deck's cards for the builder, its leaders left out. */
  strips: readonly Strip[];
  /** Who leads it: its commander's name; null for a deck without one. */
  leader: string | null;
  /** It has as many cards as its format asks for. */
  full: boolean;
  /** The mode the user chose; null until they do, when a deck that is not full is being built. */
  building: boolean | null;
  onBuilding: (building: boolean) => void;
  attempt: (work: (v: Vault) => Promise<void>) => Promise<void>;
}) {
  const { deck, get } = props;
  const wide = useWindowDimensions().width >= WIDE;
  const [tab, setTab] = useState<Tab>("cards");
  // Decided when the deck opens: filling it up does not close the builder under the user.
  const [unfinished] = useState(!props.full);
  const building = props.building ?? unfinished;
  const setBuilding = props.onBuilding;
  const [inspected, setInspected] = useState<Inspected | null>(null);
  const [opened, setOpened] = useState(false);
  const [lit, setLit] = useState<BracketKind | null>(null);
  const { colours, faces, counter } = useDeckSummary(deck);
  // Only a Commander deck shows them, so only one looks them up.
  const isCommander = deck.format === "commander";
  const combos = useDeckCombos(isCommander ? props.played : [], isCommander ? props.leaders : []);
  const modes = (
    <Row>
      <Button
        label="Build"
        name="Build the deck"
        selected={building}
        onPress={() => setBuilding(true)}
      />
      <Button
        label="Decklist"
        name="Show the decklist"
        selected={!building}
        onPress={() => setBuilding(false)}
      />
    </Row>
  );
  const hero = (
    <View style={[styles.hero, { backgroundColor: TINTS[colours[0] ?? ""] ?? colors.surface }]}>
      {props.face}
      <Text style={[styles.counter, props.tooLarge && styles.tooLarge]}>{props.counter}</Text>
    </View>
  );
  const figures = <Figures figures={props.figures} />;
  const curve = <Curve played={props.played} />;

  if (building) {
    const inspect: Inspect = { picked: inspected?.printingId ?? null, pick: setInspected };
    const commander = deck.format === "commander";
    const whole = wide || opened;
    const [face] = faces;
    const strips = (
      <StripList
        deck={deck}
        strips={props.strips}
        lit={commander ? lit : null}
        inspect={wide ? inspect : undefined}
        attempt={props.attempt}
      />
    );
    const panel = (
      <View role="group" aria-label="Cards in the deck" style={styles.panel}>
        {wide ? null : (
          <Button
            label={opened ? "Show the book" : "Show the whole deck"}
            name={opened ? "Collapse the deck" : "Expand the deck"}
            expanded={opened}
            onPress={() => setOpened(!opened)}
          />
        )}
        <View
          style={[styles.banner, { backgroundColor: TINTS[colours[0] ?? ""] ?? colors.surface }]}
        >
          {face ? <CardImage id={face} width={32} /> : null}
          <View style={styles.bannerText}>
            <Text style={styles.leader} numberOfLines={1}>
              {props.leader ?? deck.name}
            </Text>
            <Text style={styles.bannerNote}>
              {commander
                ? `${FORMAT_NAMES[deck.format]} · Bracket ${estimateBracket(props.played, combos === null || combos === "unknown" ? [] : combos).bracket}`
                : FORMAT_NAMES[deck.format]}
            </Text>
          </View>
          <Text style={[styles.total, props.tooLarge && styles.tooLarge]}>{counter}</Text>
        </View>
        {/* Beside the book the list comes first; on a phone it ends the panel, under what sums it up. */}
        {wide ? strips : null}
        {commander ? (
          <BracketCheck
            deck={deck}
            played={props.played}
            combos={combos}
            lit={lit}
            onLight={setLit}
            aiming={whole}
            attempt={props.attempt}
          />
        ) : null}
        {whole ? (
          <>
            {figures}
            {curve}
          </>
        ) : null}
        {!wide && opened ? get?.content : null}
        {wide ? null : strips}
        {wide ? null : (
          <Button
            label="Done"
            kind="primary"
            name="Done building"
            onPress={() => setBuilding(false)}
          />
        )}
      </View>
    );
    if (wide)
      return (
        <>
          {modes}
          {props.notices}
          <View style={styles.columns}>
            <View role="group" aria-label="Card inspector" style={styles.beside}>
              {props.inspector(inspected)}
            </View>
            <View role="group" aria-label="Add cards to the deck" style={styles.middle}>
              {props.book(inspect)}
            </View>
            <View style={styles.beside}>{panel}</View>
          </View>
        </>
      );
    return (
      <>
        {modes}
        {props.notices}
        {opened ? null : (
          <View role="group" aria-label="Add cards to the deck" style={styles.part}>
            {props.book()}
          </View>
        )}
        {panel}
      </>
    );
  }

  const add = (
    <>
      {props.book()}
      {props.add}
    </>
  );
  if (wide)
    return (
      <>
        {modes}
        {hero}
        {props.notices}
        <View style={styles.columns}>
          <View role="group" aria-label="Add cards to the deck" style={styles.beside}>
            <Heading>Add cards</Heading>
            {add}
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
    { id: "add", label: "Add", content: add },
    { id: "more", label: "More", content: props.more },
  ];
  const open = tabs.find(({ id }) => id === tab) ?? tabs[0];
  return (
    <>
      {modes}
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
  beside: { flexGrow: 1, flexShrink: 1, flexBasis: 280, minWidth: 0, gap: 12 },
  middle: { flexGrow: 3, flexShrink: 1, flexBasis: 360, minWidth: 0, gap: 10 },
  part: { gap: 10 },
  panel: {
    gap: 10,
    padding: 10,
    borderRadius: 18,
    borderWidth: 1,
    borderColor: colors.border,
    backgroundColor: colors.bar,
  },
  banner: { flexDirection: "row", alignItems: "center", gap: 10, padding: 10, borderRadius: 12 },
  bannerText: { flex: 1, minWidth: 0 },
  leader: { fontFamily: fonts.display, fontSize: 17, color: colors.text },
  bannerNote: { fontFamily: fonts.body, fontSize: 11, color: colors.text },
  total: { fontFamily: fonts.display, fontSize: 20, color: colors.text },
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
