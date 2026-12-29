import { isToken } from "@mtg/core";
import { formatMoney } from "../../money.ts";
import { describeBought, useWorth } from "../../use-worth.ts";
import { ValueOverTime } from "./ValueOverTime.tsx";
import { Link } from "expo-router";
import { useState } from "react";
import { Pressable, StyleSheet, Text, View, useWindowDimensions } from "react-native";
import { ScreenHeader } from "../../shell/ScreenHeader.tsx";
import { Icon } from "../../shell/icons.tsx";
import { WIDE, colors, fonts } from "../../theme.ts";
import { usePrintings } from "../../use-printings.ts";
import { useVault } from "../../vault-context.tsx";
import { Heading, Muted } from "../places/ui.tsx";
import { AllCards } from "./AllCards.tsx";
import { ColourBar, ColourLinks } from "./Colours.tsx";
import { DeckList, HolderList } from "./PlaceLists.tsx";
import { FromTrade, Unfiled } from "./Unfiled.tsx";
import { useColours } from "./use-colours.ts";

type Kind = "decks" | "binders" | "boxes";

/**
 * Collection home (tracer D1, canvas "Mobile · Collection home"): how much is
 * in the vault, its decks, binders and boxes, and the cards waiting to be
 * filed. A wide window has the places in its sidebar instead.
 */
export function HomeScreen() {
  const { vault } = useVault();
  const wide = useWindowDimensions().width >= WIDE;
  const [kind, setKind] = useState<Kind>("decks");
  const [adding, setAdding] = useState(false);
  const segments = [
    { kind: "decks", label: `Decks · ${vault.decks().length}` },
    { kind: "binders", label: `Binders · ${vault.binders().length}` },
    { kind: "boxes", label: `Bulk · ${vault.boxes().length}` },
  ] as const;
  return (
    <>
      <ScreenHeader eyebrow="Your vault" title="Collection">
        {wide ? null : (
          <Pressable
            role="button"
            aria-label="Add a deck, binder or box"
            aria-expanded={adding}
            onPress={() => setAdding(!adding)}
            style={styles.plus}
          >
            <Icon name="add" color={colors.onAccent} size={20} />
          </Pressable>
        )}
      </ScreenHeader>
      {adding && !wide ? (
        <View style={styles.menu}>
          <Link href="/new/deck" style={styles.choice}>
            New deck
          </Link>
          <Link href="/new/place" style={styles.choice}>
            New binder or box
          </Link>
        </View>
      ) : null}
      <Stats />
      {wide ? null : (
        <>
          <View role="tablist" aria-label="Collection type" style={styles.segments}>
            {segments.map((segment) => {
              const chosen = segment.kind === kind;
              return (
                <Pressable
                  key={segment.kind}
                  role="tab"
                  aria-selected={chosen}
                  onPress={() => setKind(segment.kind)}
                  style={[styles.segment, chosen && styles.chosen]}
                >
                  <Text style={[styles.segmentText, chosen && styles.chosenText]}>
                    {segment.label}
                  </Text>
                </Pressable>
              );
            })}
          </View>
          <View style={styles.menu}>
            <Link href="/wishlist" style={styles.choice}>
              {`Wishlist · ${vault.wishes().length}`}
            </Link>
            <Link href="/trade-pile" style={styles.choice}>
              {`Trade pile · ${vault.tradePile().length}`}
            </Link>
            <Link href="/lent" style={styles.choice}>
              {`Lent · ${vault.lentOut().length}`}
            </Link>
            <Link href="/for-sale" style={styles.choice}>
              {`For sale · ${vault.forSale().length}`}
            </Link>
          </View>
          {kind === "decks" ? (
            <DeckList />
          ) : (
            <HolderList kind={kind === "binders" ? "binder" : "box"} />
          )}
        </>
      )}
      <Unfiled />
      <FromTrade />
      {wide ? (
        <>
          <Heading>All cards</Heading>
          <AllCards />
        </>
      ) : null}
    </>
  );
}

/** The collection in figures; its value by the chosen market, tokens left out (tracer V1). */
function Stats() {
  const { vault } = useVault();
  const wide = useWindowDimensions().width >= WIDE;
  const { counts, rulesOf } = useColours();
  // Tokens are kept apart from the collection's figures (mtg-i1y.104).
  const owned = vault.copies();
  const copies = owned.filter((copy) => !isToken(rulesOf(copy.printingId)?.typeLine ?? ""));
  const tokens = owned.length - copies.length;
  const printings = usePrintings(copies.map((copy) => copy.printingId));
  const unique = new Set(
    copies.map((copy) => printings?.get(copy.printingId)?.oracleId ?? copy.printingId),
  ).size;
  const inDecks = copies.filter((copy) => copy.location.kind === "deck").length;
  const worth = useWorth(owned);
  const bought = worth && describeBought(worth);
  const count = (value: number) => value.toLocaleString("en");
  const figures = [
    { label: "cards", value: count(copies.length) },
    { label: "unique", value: count(unique) },
    { label: "in decks", value: count(inDecks) },
    ...(tokens > 0 ? [{ label: "tokens", value: count(tokens) }] : []),
    ...(worth && copies.length > 0 ? [{ label: "value", value: formatMoney(worth) }] : []),
  ];
  return (
    <View style={styles.summary}>
      <View role="group" aria-label="Your collection in figures" style={styles.stats}>
        {figures.map(({ label, value }) => (
          <View key={label} style={styles.figure}>
            <Text style={styles.value}>{value}</Text>
            <Text style={styles.label}>{label}</Text>
          </View>
        ))}
      </View>
      {worth && worth.unpriced > 0 ? (
        <Muted>{`${worth.unpriced} ${worth.unpriced === 1 ? "card has" : "cards have"} no price and ${worth.unpriced === 1 ? "is" : "are"} not in the value.`}</Muted>
      ) : null}
      {bought ? <Muted>{bought}</Muted> : null}
      {copies.length > 0 ? <ValueOverTime /> : null}
      {copies.length > 0 ? (
        <>
          <ColourBar counts={counts} />
          {/* A wide window has the same choice above its grid of cards. */}
          {wide ? null : (
            <>
              <Muted>By colour · tap to see them</Muted>
              <ColourLinks counts={counts} />
            </>
          )}
        </>
      ) : null}
    </View>
  );
}

const styles = StyleSheet.create({
  plus: {
    width: 44,
    height: 44,
    borderRadius: 22,
    backgroundColor: colors.accent,
    alignItems: "center",
    justifyContent: "center",
  },
  menu: { flexDirection: "row", flexWrap: "wrap", gap: 8 },
  choice: {
    paddingHorizontal: 14,
    paddingVertical: 12,
    borderRadius: 10,
    borderWidth: 1,
    borderColor: colors.border,
    fontFamily: fonts.bodyMedium,
    fontSize: 14,
    color: colors.text,
  },
  stats: { flexDirection: "row", gap: 8 },
  summary: {
    gap: 12,
    padding: 16,
    borderRadius: 16,
    backgroundColor: colors.surface,
    borderWidth: 1,
    borderColor: colors.border,
  },
  figure: { flex: 1, gap: 2 },
  value: { fontFamily: fonts.display, fontSize: 24, color: colors.text },
  label: { fontFamily: fonts.body, fontSize: 12, color: colors.muted },
  segments: {
    flexDirection: "row",
    gap: 4,
    padding: 4,
    borderRadius: 14,
    backgroundColor: colors.surface,
  },
  segment: {
    flex: 1,
    minHeight: 44,
    borderRadius: 10,
    alignItems: "center",
    justifyContent: "center",
  },
  chosen: { backgroundColor: colors.chosen },
  segmentText: { fontFamily: fonts.bodyMedium, fontSize: 14, color: colors.muted },
  chosenText: { fontFamily: fonts.bodySemibold, color: colors.text },
});
