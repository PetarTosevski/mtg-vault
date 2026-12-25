import {
  DECK_LAYOUTS,
  MANA_GROUPS,
  TYPE_GROUPS,
  groupCards,
  manaGroupOf,
  typeGroupOf,
} from "@mtg/core";
import type { DeckLayout, ManaGroup, TypeGroup } from "@mtg/core";
import type { CardRules } from "@mtg/protocol";
import type { ReactNode } from "react";
import { StyleSheet, Text, View } from "react-native";
import { colors, fonts } from "../../theme.ts";
import { Button, Muted, Row } from "../places/ui.tsx";

/*
 * A deck's three views (tracer 8g, decision mtg-i1y.59 point 9; canvas
 * "Desktop · Deck builder": "View: Stacks by type, By mana value, List").
 */

const LAYOUT_NAMES: Readonly<Record<DeckLayout, string>> = {
  type: "Stacks by type",
  "mana-value": "By mana value",
  list: "List",
};

const TYPE_NAMES: Readonly<Record<TypeGroup, string>> = {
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

const MANA_NAMES: Readonly<Record<ManaGroup, string>> = {
  "0": "Mana value 0",
  "1": "Mana value 1",
  "2": "Mana value 2",
  "3": "Mana value 3",
  "4": "Mana value 4",
  "5": "Mana value 5",
  "6": "Mana value 6",
  "7+": "Mana value 7+",
  land: "Lands",
  unknown: "Not checked yet",
};

/**
 * How a stacked view sorts a card into a stack: by the stack's name, which
 * is unique within the view, in the order the stacks are shown.
 */
interface Stacking {
  readonly order: readonly string[];
  readonly stackOf: (rules: CardRules | undefined) => string;
}

function stacking<G extends string>(
  order: readonly G[],
  groupOf: (rules: CardRules | undefined) => G,
  names: Readonly<Record<G, string>>,
): Stacking {
  return { order: order.map((group) => names[group]), stackOf: (rules) => names[groupOf(rules)] };
}

const STACKINGS: Readonly<Record<Exclude<DeckLayout, "list">, Stacking>> = {
  type: stacking(TYPE_GROUPS, typeGroupOf, TYPE_NAMES),
  "mana-value": stacking(MANA_GROUPS, manaGroupOf, MANA_NAMES),
};

/** The view a deck opens in until the user picks another (canvas: stacks by type). */
export const FIRST_LAYOUT: DeckLayout = "type";

/** "View" and the three views to pick from, the chosen one marked. */
export function LayoutPicker(props: { layout: DeckLayout; onPick: (layout: DeckLayout) => void }) {
  return (
    <Row>
      <Muted>View</Muted>
      {DECK_LAYOUTS.map((layout) => (
        <Button
          key={layout}
          label={LAYOUT_NAMES[layout]}
          selected={layout === props.layout}
          onPress={() => props.onPick(layout)}
        />
      ))}
    </Row>
  );
}

/**
 * A deck's cards in the chosen view: one list in the given order, or stacks
 * by type or mana value, each named with how many cards it holds. Cards keep
 * their order within a stack.
 */
export function DeckCards<T>(props: {
  layout: DeckLayout;
  items: readonly T[];
  /** The card's facts; undefined while unknown on this device. */
  rulesOf: (item: T) => CardRules | undefined;
  /** How many cards the item stands for (×count rows, missing cards). */
  countOf: (item: T) => number;
  render: (item: T) => ReactNode;
}) {
  const { layout, items, render } = props;
  if (layout === "list") return items.map(render);
  const { order, stackOf } = STACKINGS[layout];
  return groupCards(items, order, (item) => stackOf(props.rulesOf(item))).map(
    ({ group, cards }) => (
      <View key={group} style={styles.stack}>
        <Text role="heading" aria-level={3} style={styles.title}>
          {`${group} `}
          <Text style={styles.count}>
            {cards.reduce((sum, item) => sum + props.countOf(item), 0)}
          </Text>
        </Text>
        {cards.map(render)}
      </View>
    ),
  );
}

const styles = StyleSheet.create({
  stack: { gap: 6 },
  title: { fontFamily: fonts.bodySemibold, fontSize: 13, color: colors.text, marginTop: 6 },
  count: { fontFamily: fonts.body, color: colors.muted },
});
