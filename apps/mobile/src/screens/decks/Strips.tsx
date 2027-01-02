import {
  BRACKET_KINDS,
  DECK_ROLES,
  TYPE_GROUPS,
  againstTarget,
  bracketKindsOf,
  bracketLimit,
  comboBracket,
  estimateBracket,
  groupCards,
  roleOf,
  targetOf,
  typeGroupOf,
} from "@mtg/core";
import type { BracketKind, DeckSign, DeckState, TypeGroup, Vault } from "@mtg/core";
import { spellbookComboUrl } from "@mtg/protocol";
import type { Bracket, CardRules, PrintingId } from "@mtg/protocol";
import { useState } from "react";
import { Linking, Pressable, StyleSheet, Text, View } from "react-native";
import { colors, fonts, manaColors } from "../../theme.ts";
import { Button, Muted, Row } from "../places/ui.tsx";
import { ROLE_NAMES, RolePicker } from "./CardRoles.tsx";
import { RoleTargets } from "./RoleTargets.tsx";
import { Signs } from "./signs.tsx";
import type { ComboLine } from "./use-deck-combos.ts";

/*
 * The deck as the builder shows it (tracers G2, G4 and G5; canvas "Deck
 * builder v2 (Grimoire)"): each card a thin strip with its mana value, name
 * and a way out of the deck; the strips as one list, by role or by type; and
 * for a Commander deck its estimated bracket, with tiles that count the kinds
 * of card the brackets limit and point them out in the list, and one for its
 * two-card combos, which opens a list of them (tracer C1). A strip shows no
 * art: a card's picture is only ever shown whole (S3).
 */

/** One card of the deck in the builder: alike copies, proxies of a card, or one the list still misses. */
export interface Strip {
  readonly key: string;
  /** The printing to show when it is inspected; none for a card this device does not know. */
  readonly printingId: PrintingId | undefined;
  readonly name: string;
  readonly rules: CardRules | undefined;
  readonly count: number;
  /** What it is when not a card the user has in the deck. */
  readonly note?: "Proxy" | "Missing";
  readonly signs: readonly DeckSign[];
  /** Takes one of them out of the deck. */
  readonly remove: { readonly name: string; readonly work: (v: Vault) => Promise<void> };
}

/** A card picked to look at closely, on a window wide enough for the inspector. */
export interface Inspected {
  readonly printingId: PrintingId;
  readonly name: string;
}

/** How a list of cards lets one be inspected; absent where there is no inspector. */
export interface Inspect {
  readonly picked: PrintingId | null;
  readonly pick: (card: Inspected) => void;
}

const KIND_NAMES: Readonly<Record<BracketKind, { tile: string; chip: string }>> = {
  "game-changer": { tile: "Game Changers", chip: "Game Changer" },
  "mass-land-denial": { tile: "Land destruction", chip: "Land destruction" },
  "extra-turn": { tile: "Extra turns", chip: "Extra turn" },
  "fast-mana": { tile: "Fast mana", chip: "Fast mana" },
  tutor: { tile: "Tutors", chip: "Tutor" },
};

/** What a card is, for the bracket tiles: "Game Changer", "Tutor". */
export const kindChips = (rules: CardRules | undefined) =>
  bracketKindsOf(rules).map((kind) => KIND_NAMES[kind].chip);

export const TYPE_NAMES: Readonly<Record<TypeGroup, string>> = {
  creature: "Creatures",
  planeswalker: "Planeswalkers",
  battle: "Battles",
  instant: "Instants",
  sorcery: "Sorceries",
  artifact: "Artifacts",
  enchantment: "Enchantments",
  other: "Other",
  land: "Lands",
  unknown: "Not checked yet",
};

const BRACKETS: readonly Bracket[] = [1, 2, 3, 4, 5];

/** Why the cards point to their bracket, in words. */
function whyOf(
  because: readonly BracketKind[],
  counts: Readonly<Record<BracketKind, number>>,
  combos: readonly ComboLine[],
) {
  const kinds = because.map((kind) => {
    const count = counts[kind];
    switch (kind) {
      case "game-changer":
        return `${count} ${count === 1 ? "Game Changer" : "Game Changers"}`;
      case "mass-land-denial":
        return "Mass land destruction";
      case "extra-turn":
        return `${count} extra-turn cards`;
      case "fast-mana":
        return `${count} fast-mana ${count === 1 ? "Game Changer" : "Game Changers"}`;
      case "tutor":
        return KIND_NAMES[kind].tile;
    }
  });
  const [combo] = combos;
  const pairs = !combo
    ? []
    : combos.length === 1
      ? [`2-card combo: ${combo.names.join(" + ")}`]
      : [`${combos.length} 2-card combos`];
  const why = [...kinds, ...pairs];
  return why.length === 0
    ? "No Game Changers, land destruction, several extra turns or strong 2-card combos"
    : why.join(", ");
}

/**
 * A Commander deck's bracket (decision mtg-i1y.59 point 1): the one its cards
 * point to and why, against the one it aims for, and a tile for each kind of
 * card the brackets limit. A tile pressed points those cards out in the list.
 */
export function BracketCheck(props: {
  deck: DeckState;
  played: readonly (CardRules | undefined)[];
  /** Its two-card combos; "unknown" while the card list does not say, null while looking. */
  combos: readonly ComboLine[] | "unknown" | null;
  lit: BracketKind | null;
  onLight: (kind: BracketKind | null) => void;
  /** With the buttons that set the bracket to aim for. */
  aiming: boolean;
  attempt: (work: (v: Vault) => Promise<void>) => Promise<void>;
}) {
  const { deck, lit, combos } = props;
  const [listed, setListed] = useState(false);
  const known = combos !== null && combos !== "unknown";
  const {
    bracket,
    because,
    counts,
    combos: raising,
  } = estimateBracket(props.played, known ? combos : []);
  const target = deck.bracket;
  /** Its combos that fit no bracket as low as the one it aims for. */
  const comboOver = known && target !== null && combos.some((one) => comboBracket(one) > target);
  const combosValue = known ? `${combos.length}${comboOver ? " over" : ""}` : "";
  const above = target !== null && bracket > target;
  return (
    <View role="group" aria-label="Bracket check" style={styles.check}>
      <View style={[styles.estimate, above && styles.estimateAbove]}>
        <Text style={[styles.bracketNo, above && styles.aboveText]}>{bracket}</Text>
        <View style={styles.estimateText}>
          <Text style={[styles.eyebrow, above && styles.aboveText]}>
            {`Estimated bracket ${bracket}${target === null ? "" : ` · target ${target}`}`}
          </Text>
          <Text style={styles.why}>{whyOf(because, counts, raising)}</Text>
          {above ? (
            <Text
              style={styles.warning}
            >{`▲ Warning: above your target of bracket ${target}`}</Text>
          ) : null}
        </View>
      </View>
      {props.aiming ? (
        <Row>
          <Muted>Aim for</Muted>
          {BRACKETS.map((one) => (
            <Button
              key={one}
              label={String(one)}
              name={one === target ? `Stop aiming for bracket ${one}` : `Aim for bracket ${one}`}
              selected={one === target}
              onPress={() =>
                void props.attempt((v) => v.targetBracket(deck.id, one === target ? null : one))
              }
            />
          ))}
        </Row>
      ) : null}
      <View style={styles.tiles}>
        {BRACKET_KINDS.map((kind) => {
          const count = counts[kind];
          const limit = target === null ? undefined : bracketLimit(target, kind);
          const over = limit !== undefined && count > limit;
          const value = `${count}${limit === undefined ? "" : ` / ${limit}`}${over ? " over" : ""}`;
          const on = lit === kind;
          return (
            <Pressable
              key={kind}
              role="button"
              accessibilityLabel={`${KIND_NAMES[kind].tile}: ${value}`}
              aria-pressed={on}
              accessibilityState={{ selected: on }}
              onPress={() => props.onLight(on ? null : kind)}
              style={[styles.tile, over && styles.tileOver, on && styles.tileOn]}
            >
              <Text style={styles.tileLabel}>{KIND_NAMES[kind].tile}</Text>
              <Text style={[styles.tileValue, over && styles.aboveText]}>{value}</Text>
            </Pressable>
          );
        })}
        {known ? (
          <Pressable
            role="button"
            accessibilityLabel={`2-card combos: ${combosValue}`}
            aria-expanded={listed}
            accessibilityState={{ expanded: listed }}
            onPress={() => setListed(!listed)}
            style={[styles.tile, comboOver && styles.tileOver, listed && styles.tileOn]}
          >
            <Text style={styles.tileLabel}>2-card combos</Text>
            <Text style={[styles.tileValue, comboOver && styles.aboveText]}>{combosValue}</Text>
          </Pressable>
        ) : (
          <View style={styles.tile}>
            <Text style={styles.tileLabel}>2-card combos</Text>
            <Text style={styles.tileLabel}>{combos === null ? "Looking" : "Not known yet"}</Text>
          </View>
        )}
      </View>
      <Muted>Press a tile to point those cards out in the list.</Muted>
      {known && listed ? <ComboList combos={combos} /> : null}
      {known ? (
        <WebLink
          label="Combos from Commander Spellbook"
          name="Combos from Commander Spellbook: open its website"
          url="https://commanderspellbook.com/"
        />
      ) : null}
    </View>
  );
}

/** A link that leaves the app for a website. */
function WebLink(props: { label: string; name: string; url: string }) {
  return (
    <Pressable
      role="link"
      accessibilityLabel={props.name}
      onPress={() => void Linking.openURL(props.url)}
      style={styles.webLink}
    >
      <Text style={styles.webLinkText}>{props.label}</Text>
    </Pressable>
  );
}

/** What a combo means for the deck's bracket, as Commander Spellbook rates it. */
const COMBO_BRACKETS = {
  2: "Fits any bracket by itself",
  3: "Bracket 3 or higher",
  4: "Bracket 4 or higher",
  5: "Bracket 5 only",
} as const;

/**
 * The deck's two-card combos (decision mtg-i1y.111): each pair with what it
 * produces, as Commander Spellbook words it, and its page there.
 */
function ComboList({ combos }: { combos: readonly ComboLine[] }) {
  if (combos.length === 0) return <Muted>No two cards in this deck are a known combo.</Muted>;
  return (
    <View role="list" aria-label="2-card combos in the deck" style={styles.combos}>
      {combos.map(({ id, names: [first, second], results, ...combo }) => (
        <View key={id} role="listitem" style={styles.combo}>
          <Text style={styles.name}>{`${first} + ${second}`}</Text>
          <Text style={styles.comboResults}>{COMBO_BRACKETS[comboBracket(combo)]}</Text>
          {results.length > 0 ? (
            <Text style={styles.comboResults}>{results.join(", ")}</Text>
          ) : null}
          <WebLink
            label="See how it works"
            name={`How ${first} and ${second} combine, on Commander Spellbook`}
            url={spellbookComboUrl(id)}
          />
        </View>
      ))}
    </View>
  );
}

const VIEWS = [
  { key: "all", label: "Every card" },
  { key: "role", label: "By role" },
  { key: "type", label: "By type" },
] as const;
type StripView = (typeof VIEWS)[number]["key"];

interface StripGroup {
  readonly title: string | null;
  readonly strips: readonly Strip[];
  /** How many cards of the group a deck usually wants; null without a usual number. */
  readonly target: number | null;
}

const isLand = (strip: Strip) => typeGroupOf(strip.rules) === "land";

function grouped(strips: readonly Strip[], view: StripView, deck: DeckState): StripGroup[] {
  // Spells by mana value, then lands, each by name.
  const sorted = [...strips].sort(
    (a, b) =>
      Number(isLand(a)) - Number(isLand(b)) ||
      (a.rules?.manaValue ?? 0) - (b.rules?.manaValue ?? 0) ||
      a.name.localeCompare(b.name),
  );
  switch (view) {
    case "all":
      return [{ title: null, strips: sorted, target: null }];
    case "role":
      return groupCards(sorted, DECK_ROLES, (strip) => roleOf(strip.rules, deck.cardRoles)).map(
        ({ group, cards }) => ({
          title: ROLE_NAMES[group],
          strips: cards,
          target: targetOf(deck, group),
        }),
      );
    case "type":
      return groupCards(sorted, TYPE_GROUPS, (strip) => typeGroupOf(strip.rules)).map(
        ({ group, cards }) => ({ title: TYPE_NAMES[group], strips: cards, target: null }),
      );
  }
}

function countsByRole(strips: readonly Strip[], deck: DeckState): ReadonlyMap<string, number> {
  const counts = new Map<string, number>();
  for (const { rules, count } of strips) {
    const role = roleOf(rules, deck.cardRoles);
    counts.set(role, (counts.get(role) ?? 0) + count);
  }
  return counts;
}

/**
 * The deck's cards as strips: every card, by role with how many a deck usually
 * wants or its owner set for it, or by type.
 */
export function StripList(props: {
  deck: DeckState;
  strips: readonly Strip[];
  /** The kind of card a bracket tile points out. */
  lit: BracketKind | null;
  inspect: Inspect | undefined;
  attempt: (work: (v: Vault) => Promise<void>) => Promise<void>;
}) {
  const { deck, strips, lit, inspect } = props;
  const [view, setView] = useState<StripView>("all");
  /** The card whose role is being corrected, where no inspector does that (a phone). */
  const [correcting, setCorrecting] = useState<string | null>(null);
  const [targeting, setTargeting] = useState(false);
  if (strips.length === 0) return <Muted>No cards in this deck yet.</Muted>;
  return (
    <View style={styles.list}>
      <Row>
        {VIEWS.map(({ key, label }) => (
          <Button key={key} label={label} selected={key === view} onPress={() => setView(key)} />
        ))}
      </Row>
      {view === "role" ? (
        <Muted>
          {inspect
            ? "A card counted wrongly? Pick it, and change its role beside the book."
            : "A card counted wrongly? Press its name to change its role."}
        </Muted>
      ) : null}
      {view !== "role" ? null : targeting ? (
        <RoleTargets
          deck={deck}
          counts={countsByRole(strips, deck)}
          attempt={props.attempt}
          onDone={() => setTargeting(false)}
        />
      ) : (
        <Row>
          <Button
            label="Change targets"
            name={`Change the targets of ${deck.name}`}
            onPress={() => setTargeting(true)}
          />
        </Row>
      )}
      {grouped(strips, view, deck).map(({ title, strips: rows, target }) => {
        const count = rows.reduce((sum, strip) => sum + strip.count, 0);
        const standing = againstTarget(count, target);
        return (
          <View key={title ?? "all"} style={styles.group}>
            {title === null ? null : (
              <View style={styles.groupHead}>
                <Text role="heading" aria-level={3} style={styles.groupTitle}>
                  {title}
                </Text>
                <Text style={[styles.groupCount, standing === "low" && styles.aboveText]}>
                  {`${count}${target === null ? "" : ` / ${target}`}${standing === "fine" ? "" : ` · ${standing}`}`}
                </Text>
              </View>
            )}
            {target === null ? null : (
              <View aria-hidden style={styles.track}>
                <View
                  style={[
                    styles.fill,
                    { width: `${Math.min(100, Math.round((count / Math.max(1, target)) * 100))}%` },
                    standing === "low" && styles.fillLow,
                  ]}
                />
              </View>
            )}
            <View role="list" aria-label={title ?? `Cards in ${deck.name}`} style={styles.rows}>
              {rows.map((strip) => {
                const kinds = bracketKindsOf(strip.rules);
                const hit = lit !== null && kinds.includes(lit);
                const land = isLand(strip);
                const picked =
                  strip.printingId !== undefined && inspect?.picked === strip.printingId;
                const { printingId } = strip;
                const band = manaColors[bandOf(strip.rules)]?.fill ?? colors.border;
                const text = (
                  <>
                    <Text style={styles.name} numberOfLines={1}>
                      {strip.name}
                    </Text>
                    {strip.note ? (
                      <Text style={styles.note}>
                        {strip.note === "Proxy" ? "▲ Proxy" : "○ Missing"}
                      </Text>
                    ) : null}
                    <Signs signs={strip.signs} format={deck.format} />
                  </>
                );
                const { rules } = strip;
                const open = view === "role" && !inspect && correcting === strip.key;
                return (
                  <View key={strip.key} role="listitem" style={styles.rows}>
                    <View
                      style={[
                        styles.strip,
                        (hit || picked) && styles.stripLit,
                        lit !== null && !hit && styles.stripDim,
                      ]}
                    >
                      <View aria-hidden style={[styles.gem, land && styles.gemLand]}>
                        <Text style={[styles.gemText, land && styles.gemLandText]}>
                          {land ? "·" : (strip.rules?.manaValue ?? "?")}
                        </Text>
                      </View>
                      <View aria-hidden style={[styles.band, { backgroundColor: band }]} />
                      {inspect && printingId ? (
                        <Pressable
                          role="button"
                          accessibilityLabel={`Inspect ${strip.name} in the deck`}
                          aria-pressed={picked}
                          accessibilityState={{ selected: picked }}
                          onPress={() => inspect.pick({ printingId, name: strip.name })}
                          style={styles.text}
                        >
                          {text}
                        </Pressable>
                      ) : view === "role" && rules ? (
                        <Pressable
                          role="button"
                          accessibilityLabel={`Change the role of ${strip.name}`}
                          aria-expanded={open}
                          accessibilityState={{ expanded: open }}
                          onPress={() => setCorrecting(open ? null : strip.key)}
                          style={styles.text}
                        >
                          {text}
                        </Pressable>
                      ) : (
                        <View style={styles.text}>{text}</View>
                      )}
                      {hit ? <Text style={styles.chip}>{KIND_NAMES[lit].chip}</Text> : null}
                      {!hit && kinds.includes("game-changer") ? (
                        <Text accessibilityLabel="Game Changer" style={styles.chip}>
                          GC
                        </Text>
                      ) : null}
                      {strip.count > 1 ? (
                        <Text style={styles.count}>{`×${strip.count}`}</Text>
                      ) : null}
                      <Pressable
                        role="button"
                        accessibilityLabel={strip.remove.name}
                        onPress={() => void props.attempt(strip.remove.work)}
                        style={styles.minus}
                      >
                        {/* A drawn minus: a lone sign is no text a contrast check can read. */}
                        <View style={styles.minusBar} />
                      </Pressable>
                    </View>
                    {open && rules ? (
                      <RolePicker
                        deck={deck}
                        name={strip.name}
                        rules={rules}
                        attempt={props.attempt}
                      />
                    ) : null}
                  </View>
                );
              })}
            </View>
          </View>
        );
      })}
    </View>
  );
}

/** The colour mark of a card: its one colour, gold for several, grey for none. */
function bandOf(rules: CardRules | undefined): string {
  const identity = rules?.identity ?? "";
  return identity.length === 0 ? "C" : identity.length > 1 ? "M" : identity;
}

const GOLD = colors.accent;

const styles = StyleSheet.create({
  check: { gap: 8 },
  estimate: {
    flexDirection: "row",
    alignItems: "center",
    gap: 12,
    padding: 10,
    borderRadius: 12,
    borderWidth: 1,
    borderColor: "#2F6A45",
    backgroundColor: "#16261C",
  },
  estimateAbove: { borderColor: "#8E3324", backgroundColor: "#2E1A17" },
  estimateText: { flex: 1, gap: 2 },
  bracketNo: { fontFamily: fonts.display, fontSize: 30, color: "#BFE6CC" },
  eyebrow: { fontFamily: fonts.bodyMedium, fontSize: 11, color: "#BFE6CC" },
  aboveText: { color: "#F2A08C" },
  why: { fontFamily: fonts.bodySemibold, fontSize: 13, color: colors.text },
  warning: { fontFamily: fonts.bodyMedium, fontSize: 12, color: colors.accent },
  tiles: { flexDirection: "row", flexWrap: "wrap", gap: 6 },
  tile: {
    flexGrow: 1,
    flexBasis: "30%",
    minHeight: 44,
    paddingVertical: 6,
    paddingHorizontal: 10,
    borderRadius: 10,
    borderWidth: 1,
    borderColor: colors.border,
    backgroundColor: colors.surface,
    justifyContent: "center",
    gap: 1,
  },
  tileOver: { borderColor: "#8E3324", backgroundColor: "#2E1A17" },
  tileOn: { borderColor: GOLD, backgroundColor: "#2A2213" },
  tileLabel: { fontFamily: fonts.body, fontSize: 11, color: colors.muted },
  tileValue: { fontFamily: fonts.display, fontSize: 16, color: colors.text },
  combos: { gap: 6 },
  combo: {
    gap: 2,
    paddingTop: 8,
    paddingHorizontal: 10,
    borderRadius: 10,
    borderWidth: 1,
    borderColor: colors.border,
    backgroundColor: colors.surface,
  },
  comboResults: { fontFamily: fonts.body, fontSize: 12, color: colors.muted },
  webLink: { minHeight: 44, justifyContent: "center", alignSelf: "flex-start" },
  webLinkText: {
    fontFamily: fonts.bodyMedium,
    fontSize: 12,
    color: colors.accent,
    textDecorationLine: "underline",
  },
  list: { gap: 10 },
  group: { gap: 4 },
  groupHead: { flexDirection: "row", justifyContent: "space-between", alignItems: "baseline" },
  groupTitle: { fontFamily: fonts.bodySemibold, fontSize: 12, color: colors.text },
  groupCount: { fontFamily: fonts.display, fontSize: 15, color: colors.text },
  track: { height: 4, borderRadius: 2, backgroundColor: colors.barBorder, overflow: "hidden" },
  fill: { height: 4, backgroundColor: GOLD },
  fillLow: { backgroundColor: "#D9472B" },
  rows: { gap: 4 },
  strip: {
    minHeight: 44,
    flexDirection: "row",
    alignItems: "stretch",
    borderRadius: 8,
    borderWidth: 1,
    borderColor: colors.border,
    backgroundColor: "#1A1C23",
    overflow: "hidden",
  },
  stripLit: { borderColor: GOLD },
  stripDim: { opacity: 0.45 },
  gem: { width: 34, alignItems: "center", justifyContent: "center", backgroundColor: GOLD },
  gemLand: { backgroundColor: "#3A3D48" },
  gemText: { fontFamily: fonts.bodySemibold, fontSize: 13, color: colors.onAccent },
  gemLandText: { color: colors.text },
  band: { width: 5 },
  text: { flex: 1, minWidth: 0, justifyContent: "center", paddingHorizontal: 10, gap: 1 },
  name: { fontFamily: fonts.bodySemibold, fontSize: 13, color: colors.text },
  note: { fontFamily: fonts.bodyMedium, fontSize: 12, color: colors.muted },
  chip: {
    alignSelf: "center",
    marginRight: 6,
    paddingVertical: 2,
    paddingHorizontal: 5,
    borderRadius: 4,
    backgroundColor: GOLD,
    fontFamily: fonts.bodySemibold,
    fontSize: 10,
    color: colors.onAccent,
  },
  count: {
    alignSelf: "center",
    marginRight: 8,
    fontFamily: fonts.bodySemibold,
    fontSize: 12,
    color: colors.text,
  },
  minus: {
    width: 44,
    alignItems: "center",
    justifyContent: "center",
    backgroundColor: "#0A0A0C",
  },
  minusBar: { width: 12, height: 2, borderRadius: 1, backgroundColor: colors.text },
});
