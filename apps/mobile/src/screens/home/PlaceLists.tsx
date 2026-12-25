import type { DeckState } from "@mtg/core";
import { Link } from "expo-router";
import type { Href } from "expo-router";
import type { ReactNode } from "react";
import { StyleSheet, Text, View } from "react-native";
import { CardImage } from "../../card-image.tsx";
import { colors, fonts, manaColors } from "../../theme.ts";
import { useVault } from "../../vault-context.tsx";
import { useDeckSummary } from "../decks/use-deck-summary.ts";
import { FORMAT_NAMES } from "../decks/formats.ts";
import { Muted } from "../places/ui.tsx";
import { usePlaces } from "./use-places.ts";

/** Every deck with its face, colours and how much of it is there (canvas "Mobile · Collection home"). */
export function DeckList() {
  const { vault } = useVault();
  const decks = vault.decks();
  if (decks.length === 0) return <Muted>No decks yet.</Muted>;
  return (
    <List name="Your decks">
      {decks.map((deck) => (
        <DeckItem key={deck.id} deck={deck} />
      ))}
    </List>
  );
}

function DeckItem({ deck }: { deck: DeckState }) {
  const { faces, companions, colours, counter, share } = useDeckSummary(deck);
  return (
    <PlaceLink href={`/deck/${deck.id}`} name={`Open deck ${deck.name}`}>
      {faces.slice(0, 2).map((id) => (
        <CardImage key={id} id={id} width={52} />
      ))}
      {companions.map((id) => (
        <CardImage key={id} id={id} width={30} />
      ))}
      <View style={styles.text}>
        <View style={styles.line}>
          <Text numberOfLines={1} style={styles.name}>
            {deck.name}
          </Text>
          <View style={styles.pips}>
            {[...colours].map((colour) => (
              <View
                key={colour}
                style={[styles.pip, { backgroundColor: manaColors[colour]?.fill }]}
              >
                <Text style={[styles.pipText, { color: manaColors[colour]?.text }]}>{colour}</Text>
              </View>
            ))}
          </View>
        </View>
        <Muted>{`${FORMAT_NAMES[deck.format]} · ${deck.deckKind === "list" ? "list" : "built"}`}</Muted>
        <View style={styles.line}>
          <View style={styles.track}>
            <View style={[styles.done, { width: `${Math.round(share * 100)}%` }]} />
          </View>
          <Text style={styles.count}>{counter}</Text>
        </View>
      </View>
    </PlaceLink>
  );
}

/** Binders, or bulk boxes, each with how many cards it holds. */
export function HolderList({ kind }: { kind: "binder" | "box" }) {
  const places = usePlaces();
  const holders = kind === "binder" ? places.binders : places.boxes;
  if (holders.length === 0)
    return <Muted>{kind === "binder" ? "No binders yet." : "No boxes yet."}</Muted>;
  return (
    <List name={kind === "binder" ? "Your binders" : "Your boxes"}>
      {holders.map(({ id, name, count }) => (
        <PlaceLink key={id} href={`/${kind}/${id}`} name={`Open ${kind} ${name}`}>
          <View style={styles.text}>
            <Text numberOfLines={1} style={styles.name}>
              {name}
            </Text>
            <Muted>{`${count} ${count === "1" ? "card" : "cards"}`}</Muted>
          </View>
        </PlaceLink>
      ))}
    </List>
  );
}

const List = ({ name, children }: { name: string; children: ReactNode }) => (
  <View role="group" aria-label={name} style={styles.list}>
    {children}
  </View>
);

function PlaceLink(props: { href: Href; name: string; children: ReactNode }) {
  return (
    <Link href={props.href} aria-label={props.name} style={styles.place}>
      <View style={styles.inner}>{props.children}</View>
    </Link>
  );
}

const styles = StyleSheet.create({
  list: { gap: 10 },
  // Links are inline text on the web: a flex box lets the row fill them.
  place: {
    display: "flex",
    borderRadius: 14,
    backgroundColor: colors.surface,
    borderWidth: 1,
    borderColor: colors.border,
  },
  inner: {
    flex: 1,
    minHeight: 60,
    padding: 10,
    flexDirection: "row",
    alignItems: "center",
    gap: 12,
  },
  text: { flex: 1, minWidth: 0, gap: 6 },
  line: { flexDirection: "row", alignItems: "center", gap: 8 },
  name: { flex: 1, fontFamily: fonts.bodySemibold, fontSize: 15, color: colors.text },
  pips: { flexDirection: "row", gap: 3 },
  pip: { width: 16, height: 16, borderRadius: 8, alignItems: "center", justifyContent: "center" },
  pipText: { fontFamily: fonts.bodySemibold, fontSize: 10, lineHeight: 14 },
  track: {
    flex: 1,
    height: 4,
    borderRadius: 2,
    backgroundColor: colors.border,
    overflow: "hidden",
  },
  done: { height: 4, backgroundColor: colors.accent },
  count: { fontFamily: fonts.body, fontSize: 12, color: colors.text },
});
