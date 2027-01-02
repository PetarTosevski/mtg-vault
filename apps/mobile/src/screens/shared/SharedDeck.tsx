import { TYPE_GROUPS, spotlightOf, typeGroupOf } from "@mtg/core";
import type { CardCatalog, ShownCard, Spotlight } from "@mtg/core";
import type { OracleId, PriceMarket, PublicDeck } from "@mtg/protocol";
import { useRef, useState } from "react";
import type { ComponentRef, ReactNode, RefObject } from "react";
import { StyleSheet, Text, View, useWindowDimensions } from "react-native";
import { CardImage } from "../../card-image.tsx";
import { formatMoney } from "../../money.ts";
import { WIDE, colors, deckTints, fonts, manaColors } from "../../theme.ts";
import { QrCode } from "../../qr-code.tsx";
// No extension: Metro picks save-picture.web.ts for the web build.
import { SAVE_PICTURE, savePicture } from "../../save-picture";
import { MARKET_NAMES } from "../../use-worth.ts";
import { RoleChips } from "../decks/DeckAbout.tsx";
import { FORMAT_NAMES, sideOf, slotName } from "../decks/formats.ts";
import { TYPE_NAMES } from "../decks/Strips.tsx";
import { Button, ErrorText, Heading, Muted, Row } from "../places/ui.tsx";
import { useShownDeck } from "./use-shown-deck.ts";

const COLOUR_NAMES: Readonly<Record<string, string>> = {
  W: "White",
  U: "Blue",
  B: "Black",
  R: "Red",
  G: "Green",
};

/**
 * A deck as anyone may see it (decision mtg-i1y.119): its poster, then every
 * card. `listVersion` is null while this device has no card list yet: what
 * the deck says of itself shows meanwhile. `footer` comes under the poster.
 */
export function SharedDeck(props: {
  deck: PublicDeck;
  catalog: CardCatalog;
  listVersion: string | null;
  source: PriceMarket;
  footer?: ReactNode;
  /** The deck's public link, for a QR code on the poster; left out for a private deck. */
  link?: string;
  /** For the owner: which cards are picked as highlights, and a way to change that. */
  pick?: HighlightPick;
}) {
  const { deck, source } = props;
  const poster = useRef<ComponentRef<typeof View>>(null);
  const shown = useShownDeck(deck, props.catalog, props.listVersion);
  const spot = shown
    ? spotlightOf(deck.format, shown.cards, source, {
        picked: deck.highlights,
        combos: shown.combos,
        ...(deck.cardRoles && { cardRoles: deck.cardRoles }),
      })
    : null;
  return (
    <View style={styles.page}>
      {/* The picture is this view and all in it: on the app's ground, so its corners are not left empty. */}
      <View ref={poster} collapsable={false} style={styles.picture}>
        <Poster deck={deck} spot={spot} source={source} link={props.link} />
      </View>
      {spot ? <SavePoster poster={poster} name={deck.name} /> : null}
      {props.footer ? <View style={styles.beneath}>{props.footer}</View> : null}
      {shown ? (
        <CardList deck={deck} cards={shown.cards} unknown={shown.unknown} pick={props.pick} />
      ) : (
        <Muted>
          {props.listVersion === null ? "Loading the card list…" : "Loading the cards…"}
        </Muted>
      )}
    </View>
  );
}

/** The owner's picks for the poster: at most four cards, changed one at a time. */
export interface HighlightPick {
  readonly picked: readonly OracleId[];
  readonly toggle: (card: OracleId) => void;
}

const MAX_HIGHLIGHTS = 4;

function Poster(props: {
  deck: PublicDeck;
  spot: Spotlight | null;
  source: PriceMarket;
  link?: string;
}) {
  const { deck, spot, source } = props;
  const wide = useWindowDimensions().width >= WIDE;
  const commander = deck.format === "commander";
  const leaders = spot?.leaders ?? [];
  const title =
    leaders.length > 0 ? leaders.map((card) => card.printing.name).join(" & ") : deck.name;
  // The estimate by its cards and combos, and beside it the bracket its owner aims for.
  const bracket = spot?.bracket
    ? `Bracket ${spot.bracket}${deck.bracket === null ? "" : ` · aims for ${deck.bracket}`}`
    : deck.bracket !== null
      ? `Aims for bracket ${deck.bracket}`
      : null;
  const figures = spot
    ? [
        ...(commander ? [{ label: "Game Changers", value: spot.gameChangers }] : []),
        { label: "Ramp", value: spot.ramp },
        { label: "Card draw", value: spot.draw },
        { label: "Interaction", value: spot.interaction },
      ]
    : [];
  return (
    <View
      role="group"
      aria-label={`Spotlight on ${deck.name}`}
      style={[
        styles.poster,
        { backgroundColor: deckTints[spot?.colours[0] ?? ""] ?? colors.surface },
      ]}
    >
      <View style={styles.top}>
        <Text style={styles.eyebrow}>{commander ? "COMMANDER SPOTLIGHT" : "DECK SPOTLIGHT"}</Text>
        {deck.by ? <Text style={styles.by}>{`by @${deck.by}`}</Text> : null}
      </View>
      <View style={styles.lead}>
        {leaders.length > 0 ? (
          <View style={styles.leaders}>
            {leaders.map((card) => (
              <CardImage key={card.printing.id} id={card.printing.id} width={wide ? 200 : 120} />
            ))}
          </View>
        ) : null}
        <View style={styles.about}>
          {spot && spot.colours !== "" ? (
            <View role="list" aria-label="Colours" style={styles.pips}>
              {[...spot.colours].map((colour) => (
                <View
                  key={colour}
                  role="listitem"
                  aria-label={COLOUR_NAMES[colour]}
                  style={[styles.pip, { backgroundColor: manaColors[colour]?.fill }]}
                />
              ))}
            </View>
          ) : null}
          <Text role="heading" aria-level={1} style={[styles.title, wide && styles.titleWide]}>
            {title}
          </Text>
          <Text style={styles.sub}>
            {title === deck.name
              ? FORMAT_NAMES[deck.format]
              : `${deck.name} · ${FORMAT_NAMES[deck.format]}`}
          </Text>
          {deck.description ? <Text style={styles.description}>{deck.description}</Text> : null}
          {bracket ? <Text style={styles.bracket}>{bracket}</Text> : null}
          <RoleChips roles={deck.roles} />
        </View>
      </View>
      {spot ? (
        <>
          <View role="list" aria-label="Cards by type" style={styles.tiles}>
            {spot.types.map(({ group, count }) => (
              <View key={group} role="listitem" style={styles.tile}>
                <Text style={styles.tileValue}>{count}</Text>
                <Text style={styles.tileLabel}>{TYPE_NAMES[group]}</Text>
              </View>
            ))}
          </View>
          <View role="list" aria-label="What the cards do" style={styles.tiles}>
            {figures.map(({ label, value }) => (
              <View key={label} role="listitem" style={styles.figure}>
                <Text style={styles.figureValue}>{value}</Text>
                <Text style={styles.tileLabel}>{label}</Text>
              </View>
            ))}
          </View>
          <View style={styles.worthRow}>
            {spot.highlights.length > 0 ? <Heading>Card highlights</Heading> : <View />}
            {spot.worth.amount > 0 ? (
              <Text style={styles.worth}>
                {`${formatMoney(spot.worth)} on ${MARKET_NAMES[source]}`}
                {spot.worth.unpriced > 0 ? ` · ${spot.worth.unpriced} without a price` : ""}
              </Text>
            ) : null}
          </View>
          {spot.highlights.length > 0 ? (
            <View role="list" aria-label="Card highlights" style={styles.highlights}>
              {spot.highlights.map((card) => (
                <View key={card.printing.id} role="listitem" style={styles.highlight}>
                  <CardImage id={card.printing.id} width={wide ? 170 : 130} />
                  <Text style={styles.highlightName}>{card.printing.name}</Text>
                </View>
              ))}
            </View>
          ) : null}
        </>
      ) : null}
      {props.link ? (
        <View style={[styles.footer, styles.scan]}>
          <QrCode text={props.link} name={`QR code of the link to ${deck.name}`} width={96} />
          <Text style={styles.scanText}>Scan to open the full deck</Text>
        </View>
      ) : null}
      <Text style={styles.made}>Made with Black Lotus</Text>
    </View>
  );
}

/** "Krenko's Goblins!" as a file name: "Krenko-s-Goblins-spotlight". */
export const pictureName = (deckName: string): string =>
  [...deckName.split(/[^\p{L}\p{N}]+/u).filter((word) => word !== ""), "spotlight"].join("-");

/** Saves the poster as a picture (decision mtg-i1y.119): a download on the web, the share menu on a phone. */
function SavePoster(props: { poster: RefObject<ComponentRef<typeof View> | null>; name: string }) {
  const [busy, setBusy] = useState(false);
  const [failed, setFailed] = useState(false);
  async function save() {
    setBusy(true);
    setFailed(false);
    try {
      await savePicture(props.poster, pictureName(props.name));
    } catch (error) {
      // Not swallowed: the reason reaches the console, the user can press again.
      console.warn("The poster could not be saved.", error);
      setFailed(true);
    } finally {
      setBusy(false);
    }
  }
  return (
    <>
      <Row>
        <Button
          label={busy ? "Drawing the picture…" : SAVE_PICTURE}
          name={`${SAVE_PICTURE}: the poster of ${props.name}`}
          disabled={busy}
          onPress={() => void save()}
        />
      </Row>
      <ErrorText>{failed ? "The picture could not be made. Try again." : null}</ErrorText>
    </>
  );
}

/** Picks a card for the poster, or takes it off; a fifth cannot be picked. */
function HighlightButton(props: { card: ShownCard; pick: HighlightPick; full: boolean }) {
  const { name, oracleId } = props.card.printing;
  const on = props.pick.picked.includes(oracleId);
  return (
    <Button
      label={on ? "★ Highlighted" : "Highlight"}
      name={on ? `Stop highlighting ${name}` : `Highlight ${name} on the poster`}
      selected={on}
      disabled={!on && props.full}
      onPress={() => props.pick.toggle(oracleId)}
    />
  );
}

const capital = (text: string) => text.charAt(0).toUpperCase() + text.slice(1);

const lineOf = ({ count, printing, finish }: ShownCard) =>
  `${count} ${printing.name} · ${printing.set.toUpperCase()} #${printing.collectorNumber}${
    finish === null || finish === "nonfoil" ? "" : ` · ${finish}`
  }`;

/** Every card: the leaders, the rest by type, then what is kept beside the deck. */
function CardList(props: {
  deck: PublicDeck;
  cards: readonly ShownCard[];
  unknown: number;
  pick?: HighlightPick;
}) {
  const { deck, cards, pick } = props;
  const full = (pick?.picked.length ?? 0) >= MAX_HIGHLIGHTS;
  const total = (some: readonly ShownCard[]) => some.reduce((sum, card) => sum + card.count, 0);
  const slots = (["commander", "signature"] as const).flatMap((part) => {
    const inSlot = cards.filter((card) => card.part === part);
    return inSlot.length > 0
      ? [{ title: capital(slotName(deck.format, part)), cards: inSlot }]
      : [];
  });
  const main = cards.filter((card) => card.part === "main");
  const side = cards.filter((card) => card.part === "side");
  const groups = [
    ...slots,
    ...TYPE_GROUPS.flatMap((group) => {
      const ofType = main.filter((card) => typeGroupOf(card.rules) === group);
      return ofType.length > 0 ? [{ title: TYPE_NAMES[group], cards: ofType }] : [];
    }),
    ...(side.length > 0 ? [{ title: sideOf(deck.format).title, cards: side }] : []),
  ];
  return (
    <View style={styles.list}>
      {groups.map(({ title, cards: inGroup }) => (
        <View key={title} style={styles.group}>
          <Heading>{`${title} · ${total(inGroup)}`}</Heading>
          <View role="list" aria-label={title} style={styles.group}>
            {inGroup.map((card) => (
              <View
                key={`${card.part}:${card.printing.id}:${card.finish ?? "any"}`}
                role="listitem"
                style={styles.row}
              >
                <CardImage id={card.printing.id} />
                <Text style={styles.rowText}>{lineOf(card)}</Text>
                {pick && card.part !== "side" ? (
                  <HighlightButton card={card} pick={pick} full={full} />
                ) : null}
              </View>
            ))}
          </View>
        </View>
      ))}
      {props.unknown > 0 ? (
        <Muted>{`${props.unknown} more that this device's card list does not know yet.`}</Muted>
      ) : null}
      {cards.length === 0 && props.unknown === 0 ? <Muted>No cards yet.</Muted> : null}
    </View>
  );
}

const styles = StyleSheet.create({
  page: { gap: 20 },
  picture: { backgroundColor: colors.ground },
  beneath: { gap: 10 },
  made: { fontFamily: fonts.body, fontSize: 12, color: colors.text, textAlign: "right" },
  poster: { gap: 16, padding: 20, borderRadius: 20 },
  top: { flexDirection: "row", flexWrap: "wrap", justifyContent: "space-between", gap: 8 },
  by: { fontFamily: fonts.bodySemibold, fontSize: 14, color: colors.text },
  scan: { flexDirection: "row", alignItems: "center", gap: 14 },
  scanText: { flex: 1, fontFamily: fonts.bodyMedium, fontSize: 15, color: colors.text },
  eyebrow: { fontFamily: fonts.bodySemibold, fontSize: 12, letterSpacing: 2, color: colors.text },
  lead: { flexDirection: "row", flexWrap: "wrap", gap: 18 },
  leaders: { flexDirection: "row", gap: 8 },
  about: { flexGrow: 1, flexShrink: 1, flexBasis: 240, gap: 8 },
  pips: { flexDirection: "row", gap: 6 },
  pip: { width: 18, height: 18, borderRadius: 9, borderWidth: 1, borderColor: colors.ground },
  title: { fontFamily: fonts.display, fontSize: 26, lineHeight: 32, color: colors.text },
  titleWide: { fontSize: 38, lineHeight: 44 },
  sub: { fontFamily: fonts.body, fontSize: 15, color: colors.text },
  description: { fontFamily: fonts.body, fontSize: 15, lineHeight: 22, color: colors.text },
  bracket: {
    alignSelf: "flex-start",
    paddingHorizontal: 12,
    paddingVertical: 6,
    borderRadius: 8,
    borderWidth: 1,
    borderColor: colors.accent,
    fontFamily: fonts.bodySemibold,
    fontSize: 14,
    color: colors.text,
  },
  tiles: { flexDirection: "row", flexWrap: "wrap", gap: 8 },
  tile: {
    flexGrow: 1,
    flexBasis: 90,
    alignItems: "center",
    gap: 2,
    padding: 8,
    borderRadius: 10,
    backgroundColor: colors.ground,
  },
  tileValue: { fontFamily: fonts.display, fontSize: 20, color: colors.text },
  tileLabel: { fontFamily: fonts.body, fontSize: 12, color: colors.text },
  figure: {
    flexGrow: 1,
    flexBasis: 120,
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "center",
    gap: 8,
    padding: 8,
    borderRadius: 10,
    borderWidth: 1,
    borderColor: colors.border,
  },
  figureValue: { fontFamily: fonts.display, fontSize: 24, color: colors.text },
  worthRow: {
    flexDirection: "row",
    flexWrap: "wrap",
    justifyContent: "space-between",
    alignItems: "center",
    gap: 8,
  },
  worth: { fontFamily: fonts.bodySemibold, fontSize: 15, color: colors.text },
  highlights: { flexDirection: "row", flexWrap: "wrap", gap: 12 },
  highlight: { gap: 6, maxWidth: 170 },
  highlightName: { fontFamily: fonts.bodyMedium, fontSize: 13, color: colors.text },
  footer: { gap: 10, paddingTop: 14, borderTopWidth: 1, borderColor: colors.border },
  list: { gap: 18 },
  group: { gap: 6 },
  row: { flexDirection: "row", alignItems: "center", gap: 10, minHeight: 54 },
  rowText: { flex: 1, fontFamily: fonts.body, fontSize: 14, color: colors.text },
});
