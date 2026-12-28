import { colourGroupOf, readQuery, searchedPlaces } from "@mtg/core";
import type { ColourGroup, CopyState } from "@mtg/core";
import type { PrintingId } from "@mtg/protocol";
import { useMemo, useState } from "react";
import { Image, Pressable, StyleSheet, Text, View } from "react-native";
import { cardImageUrl } from "../../card-image.tsx";
import { useSession } from "../../shell/session.tsx";
import { colors, fonts } from "../../theme.ts";
import { useCardTexts, usePrintings } from "../../use-printings.ts";
import { useVault } from "../../vault-context.tsx";
import { CardSearch } from "../CardSearch.tsx";
import { describeLocation } from "../places/describe.ts";
import { Button, Field, Muted, Row } from "../places/ui.tsx";
import { ColourFilter } from "./Colours.tsx";
import { useColours } from "./use-colours.ts";

/** Printings drawn at a time: a vault can hold thousands. */
const STEP = 60;

/** What a search can ask, shown until something is typed. */
const HINT =
  "A name, or t:goblin, o:draw, c:r, id:wu, m:2rr, mv<=2, pow>=4, kw:flying, r:rare, s:mh2, f:modern, in:binder, deck:burn, cond:lp, lang:ja. A minus before a part turns it around.";

/**
 * Every printing in the vault as a grid of cards (tracer D4, canvas "Desktop ·
 * Collection"), by name; pressing one opens it beside the grid. Any number of
 * colours narrows it down (tracer S2a), and so does a typed search (tracer
 * S1a): copies that do not match are left out, also of a printing's count.
 * The search looks in the user's cards or, by choice, in every card there is
 * (tracer S1c, decision mtg-i1y.98), where a card can be added; what is typed
 * stays when switching.
 */
export function AllCards({ first }: { first?: ColourGroup }) {
  const [text, setText] = useState("");
  const [everything, setEverything] = useState(false);
  return (
    <View role="group" aria-label="All cards" style={styles.all}>
      <Row>
        <Button
          label="Your cards"
          name="Look in your cards"
          selected={!everything}
          onPress={() => setEverything(false)}
        />
        <Button
          label="Every card"
          name="Look in every card"
          selected={everything}
          onPress={() => setEverything(true)}
        />
      </Row>
      {everything ? (
        <CardSearch label="Search every card" text={text} onText={setText} />
      ) : (
        <YourCards text={text} onText={setText} {...(first ? { first } : {})} />
      )}
    </View>
  );
}

/** The user's own cards as a grid, narrowed by the typed search and the chosen colours. */
function YourCards(props: { first?: ColourGroup; text: string; onText: (text: string) => void }) {
  const { first, text, onText: setText } = props;
  const { vault } = useVault();
  const { nameOf, opened, setOpened } = useSession();
  const [shown, setShown] = useState(STEP);
  const { counts, rulesOf } = useColours();
  const [chosen, setChosen] = useState<ReadonlySet<ColourGroup>>(new Set(first ? [first] : []));
  const query = useMemo(() => readQuery(text), [text]);
  const owned = vault.copies();
  const ownedIds = owned.map((copy) => copy.printingId);
  const printings = usePrintings(ownedIds);
  const texts = useCardTexts(ownedIds);
  const placeOf = searchedPlaces({
    binders: vault.binders(),
    boxes: vault.boxes(),
    decks: vault.decks(),
  });
  const byPrinting = new Map<PrintingId, CopyState[]>();
  for (const copy of owned) {
    const found =
      query.empty ||
      query.matches({
        name: nameOf(copy.printingId),
        printing: printings?.get(copy.printingId),
        rules: rulesOf(copy.printingId),
        text: texts?.get(copy.printingId),
        attributes: copy.attributes,
        place: placeOf(copy.location),
      });
    if (!found) continue;
    const alike = byPrinting.get(copy.printingId);
    if (alike) alike.push(copy);
    else byPrinting.set(copy.printingId, [copy]);
  }
  const wanted = (id: PrintingId) => {
    const group = colourGroupOf(rulesOf(id));
    return chosen.size === 0 || (group !== undefined && chosen.has(group));
  };
  const cards = [...byPrinting]
    .filter(([id]) => wanted(id))
    .sort(([a], [b]) => nameOf(a).localeCompare(nameOf(b)));
  const drawn = cards.slice(0, shown);
  const more = Math.min(STEP, cards.length - shown);

  return (
    <>
      {owned.length === 0 ? (
        <Muted>No cards yet: add some, or import a list.</Muted>
      ) : (
        <>
          <Field
            label="Search your cards"
            value={text}
            onChange={(next) => {
              setText(next);
              setShown(STEP);
            }}
          />
          {query.unread.length > 0 ? (
            <Text role="status" style={styles.unread}>
              {`Not understood, so left out: ${query.unread.join(" ")}`}
            </Text>
          ) : query.empty ? (
            <Muted>{HINT}</Muted>
          ) : null}
          <ColourFilter
            counts={counts}
            chosen={chosen}
            onChoose={(next) => {
              setChosen(next);
              setShown(STEP);
            }}
          />
        </>
      )}
      {owned.length > 0 && cards.length === 0 ? (
        <Muted>
          {byPrinting.size === 0 ? "No cards match this search." : "No cards of these colours."}
        </Muted>
      ) : null}
      <View style={styles.grid}>
        {drawn.map(([id, copies]) => {
          const [first] = copies;
          if (!first) return null;
          const set = printings?.get(id)?.set.toUpperCase();
          const places = new Set(copies.map((copy) => describeLocation(vault, copy.location)));
          const where =
            places.size === 1 ? describeLocation(vault, first.location) : `${places.size} places`;
          const chosen = opened?.printingId === id;
          return (
            <Pressable
              key={id}
              role="button"
              aria-label={`${nameOf(id)}, ${copies.length === 1 ? "1 copy" : `${copies.length} copies`}, ${where}`}
              aria-pressed={chosen}
              onPress={() => setOpened(first)}
              style={styles.card}
            >
              <View style={[styles.frame, chosen && styles.chosen]}>
                <Image
                  source={{ uri: cardImageUrl(id, "normal") }}
                  alt=""
                  accessibilityIgnoresInvertColors
                  style={styles.image}
                />
              </View>
              <Text numberOfLines={1} style={styles.name}>
                {nameOf(id)}
              </Text>
              <Text numberOfLines={1} style={styles.meta}>
                {[set, `×${copies.length}`, where].filter(Boolean).join(" · ")}
              </Text>
            </Pressable>
          );
        })}
      </View>
      {more > 0 ? (
        <Row>
          <Muted>{`${shown} of ${cards.length} shown`}</Muted>
          <Button
            label={`Show ${more} more`}
            name={`Show ${more} more of all cards`}
            onPress={() => setShown(shown + STEP)}
          />
        </Row>
      ) : null}
    </>
  );
}

const styles = StyleSheet.create({
  all: { gap: 12 },
  grid: { flexDirection: "row", flexWrap: "wrap", gap: 16 },
  card: { width: 150, gap: 6 },
  frame: {
    width: "100%",
    aspectRatio: 63 / 88,
    borderRadius: 10,
    borderWidth: 2,
    borderColor: colors.border,
    backgroundColor: colors.surface,
    overflow: "hidden",
  },
  chosen: { borderWidth: 3, borderColor: colors.accent },
  image: { width: "100%", height: "100%" },
  name: { fontFamily: fonts.bodySemibold, fontSize: 13, color: colors.text },
  meta: { fontFamily: fonts.body, fontSize: 12, color: colors.muted },
  unread: { fontFamily: fonts.body, fontSize: 13, color: colors.text },
});
