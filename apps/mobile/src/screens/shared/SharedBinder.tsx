import { copyPrice, isToken, worthOf } from "@mtg/core";
import type { CardCatalog } from "@mtg/core";
import { BINDER_COLUMNS, BINDER_ROWS } from "@mtg/protocol";
import type {
  CardPrinting,
  PriceMarket,
  PrintingId,
  PublicBinder,
  PublicBinderCard,
} from "@mtg/protocol";
import { useEffect, useMemo, useState } from "react";
import type { ReactNode } from "react";
import { Pressable, StyleSheet, Text, View } from "react-native";
import { CardImage } from "../../card-image.tsx";
import { formatMoney } from "../../money.ts";
import { QrCode } from "../../qr-code.tsx";
import { colors, fonts } from "../../theme.ts";
import { MARKET_NAMES, describeWorth } from "../../use-worth.ts";
import { describeAttributes } from "../places/copy-details.tsx";
import { Button, Field, Heading, Muted, Row } from "../places/ui.tsx";

/** The widest a page of pockets is drawn. */
const PAGE_WIDTH = 520;
const GAP = 8;
/** How many cards the list shows at first, and adds each time more are asked for. */
const LISTED = 60;

/** A card of the binder as this device's card list knows it. */
interface ShownCard {
  readonly card: PublicBinderCard;
  /** Undefined for a card the list does not have: an older list, or a newer card. */
  readonly printing: CardPrinting | undefined;
  /** A token counts toward no worth, as in its owner's own app (mtg-i1y.104). */
  readonly token: boolean;
  /** Today's price in the card's own finish, formatted; null without one. */
  readonly price: string | null;
}

const keyOf = (card: PublicBinderCard) => `${card.page}:${card.row}:${card.column}`;
const nameOf = ({ printing }: ShownCard) => printing?.name ?? "Unknown card";
const editionOf = ({ printing }: ShownCard) =>
  printing
    ? `${printing.set.toUpperCase()} #${printing.collectorNumber}`
    : "Not in this device's card list yet";

interface Known {
  readonly printing: CardPrinting;
  readonly token: boolean;
}

/** What the card list knows of the binder's cards, by printing; looked up again when another list arrives, null until then. */
function useKnown(
  binder: PublicBinder,
  catalog: CardCatalog,
  listVersion: string | null,
): ReadonlyMap<string, Known> | null {
  const [found, setFound] = useState<{
    of: PublicBinder;
    list: string;
    known: ReadonlyMap<string, Known>;
  } | null>(null);
  useEffect(() => {
    if (listVersion === null) return;
    let live = true;
    const ids = [...new Set(binder.cards.map((card) => card.printingId))];
    const look = async (id: PrintingId) => {
      const [printing, rules] = await Promise.all([catalog.getPrinting(id), catalog.rulesOf(id)]);
      return printing && ([id, { printing, token: isToken(rules?.typeLine ?? "") }] as const);
    };
    void Promise.all(ids.map(look)).then((all) => {
      const known = new Map(all.filter((one) => one !== undefined));
      if (live) setFound({ of: binder, list: listVersion, known });
    });
    return () => {
      live = false;
    };
  }, [binder, catalog, listVersion]);
  return found && found.of === binder && found.list === listVersion ? found.known : null;
}

/**
 * A binder as anyone may see it (decision mtg-i1y.122): whose it is and what
 * it is worth, then its cards, page by page as they lie in it or as a list to
 * search. Prices are today's, by the viewer's own market. `footer` comes under
 * what the binder says of itself.
 */
export function SharedBinder(props: {
  binder: PublicBinder;
  catalog: CardCatalog;
  /** Null while this device has no card list yet. */
  listVersion: string | null;
  source: PriceMarket;
  link: string;
  footer?: ReactNode;
}) {
  const { binder, source } = props;
  const known = useKnown(binder, props.catalog, props.listVersion);
  const [view, setView] = useState<"pages" | "list">("pages");
  const cards = useMemo<readonly ShownCard[]>(
    () =>
      binder.cards.map((card) => {
        const { printing, token = false } = known?.get(card.printingId) ?? {};
        const price = printing && copyPrice(printing, source, card.finish);
        return { card, printing, token, price: price ? formatMoney(price) : null };
      }),
    [binder, known, source],
  );
  const worth = known
    ? worthOf(
        cards
          .filter((one) => !one.token)
          .map(({ card, printing }) => ({ printing, finish: card.finish })),
        source,
      )
    : null;
  const count = `${cards.length}${binder.more ? "+" : ""} ${cards.length === 1 ? "card" : "cards"}`;
  return (
    <View style={styles.page}>
      <View role="group" aria-label={`About ${binder.name}`} style={styles.about}>
        <View style={styles.words}>
          <Text style={styles.eyebrow}>BINDER</Text>
          <Text role="heading" aria-level={1} style={styles.title}>
            {binder.name}
          </Text>
          {binder.by ? <Text style={styles.by}>{`by @${binder.by}`}</Text> : null}
          <Muted>
            {worth && cards.length > 0
              ? `${count} · ${describeWorth(worth)} on ${MARKET_NAMES[source]}`
              : count}
          </Muted>
        </View>
        <QrCode text={props.link} name={`QR code of the link to ${binder.name}`} width={96} />
      </View>
      {props.footer ? <View style={styles.group}>{props.footer}</View> : null}
      {binder.more ? (
        <Muted>{`This binder is bigger than one page can show: here are ${cards.length} of its cards.`}</Muted>
      ) : null}
      {cards.length === 0 ? (
        <Muted>No cards yet.</Muted>
      ) : !known ? (
        <Muted>
          {props.listVersion === null ? "Loading the card list…" : "Loading the cards…"}
        </Muted>
      ) : (
        <>
          <Row>
            <Button label="Pages" selected={view === "pages"} onPress={() => setView("pages")} />
            <Button label="List" selected={view === "list"} onPress={() => setView("list")} />
          </Row>
          {view === "pages" ? <Pages cards={cards} /> : <List cards={cards} />}
        </>
      )}
    </View>
  );
}

/** The binder's pages that hold cards, one at a time; a pressed card is shown closer. */
function Pages({ cards }: { cards: readonly ShownCard[] }) {
  const numbers = [...new Set(cards.map(({ card }) => card.page))];
  const [at, setAt] = useState(0);
  const [width, setWidth] = useState(0);
  const [picked, setPicked] = useState<string | null>(null);
  const page = numbers[at] ?? 1;
  const here = new Map(
    cards.flatMap((one) => (one.card.page === page ? [[keyOf(one.card), one] as const] : [])),
  );
  const close = picked === null ? undefined : here.get(picked);
  const pocket = Math.max(
    60,
    Math.floor((Math.min(PAGE_WIDTH, width || 320) - GAP * (BINDER_COLUMNS - 1)) / BINDER_COLUMNS),
  );
  const turn = (by: 1 | -1) => {
    setPicked(null);
    setAt(at + by);
  };
  return (
    <View style={styles.group} onLayout={(e) => setWidth(e.nativeEvent.layout.width)}>
      <Row>
        <Button
          label="Previous"
          name="Previous page"
          disabled={at === 0}
          onPress={() => turn(-1)}
        />
        <Text role="status" style={styles.where}>
          {`Page ${page} · ${at + 1} of ${numbers.length}`}
        </Text>
        <Button
          label="Next"
          name="Next page"
          disabled={at === numbers.length - 1}
          onPress={() => turn(1)}
        />
      </Row>
      {Array.from({ length: BINDER_ROWS }, (_, n) => n + 1).map((row) => {
        const filled = [...here.values()].some(({ card }) => card.row === row);
        return (
          <View key={row} style={styles.group}>
            <View
              {...(filled ? { role: "list", "aria-label": `Page ${page}, row ${row}` } : {})}
              style={styles.pockets}
            >
              {Array.from({ length: BINDER_COLUMNS }, (_, n) => `${page}:${row}:${n + 1}`).map(
                (key) => (
                  <Pocket
                    key={key}
                    one={here.get(key)}
                    width={pocket}
                    picked={picked === key}
                    onPress={() => setPicked(picked === key ? null : key)}
                  />
                ),
              )}
            </View>
            {/* Right under its own row, so it opens where the card was pressed. */}
            {close?.card.row === row ? (
              <View role="group" aria-label="Card looked at" style={styles.close}>
                <CardImage id={close.card.printingId} width={150} />
                <View style={styles.words}>
                  <Heading>{nameOf(close)}</Heading>
                  <Details one={close} />
                </View>
              </View>
            ) : null}
          </View>
        );
      })}
      {close ? null : <Muted>Press a card to look at it closer.</Muted>}
    </View>
  );
}

/** One pocket of a page: a card to press, or an empty one. */
function Pocket(props: {
  one: ShownCard | undefined;
  width: number;
  picked: boolean;
  onPress: () => void;
}) {
  const { one, width, picked } = props;
  if (!one)
    return (
      <View aria-hidden style={[styles.empty, { width, minHeight: Math.round(width * 1.395) }]} />
    );
  return (
    <View role="listitem" style={{ width }}>
      <Pressable
        role="button"
        accessibilityLabel={`Look at ${nameOf(one)}`}
        aria-expanded={picked}
        accessibilityState={{ expanded: picked }}
        onPress={props.onPress}
        style={[styles.pocket, picked && styles.picked]}
      >
        <CardImage id={one.card.printingId} width={width - 4} />
        <Text numberOfLines={1} style={styles.small}>
          {[one.card.condition, one.price].filter(Boolean).join(" · ")}
        </Text>
      </Pressable>
    </View>
  );
}

function Details({ one }: { one: ShownCard }) {
  return (
    <>
      <Muted>{editionOf(one)}</Muted>
      <Muted>{describeAttributes(one.card)}</Muted>
      <Text style={styles.price}>{one.price ?? "No price"}</Text>
    </>
  );
}

/** Every card by name, with a box to search it. */
function List({ cards }: { cards: readonly ShownCard[] }) {
  const [typed, setTyped] = useState("");
  const [shown, setShown] = useState(LISTED);
  const wanted = typed.trim().toLowerCase();
  const found = cards
    .filter((one) => nameOf(one).toLowerCase().includes(wanted))
    .sort((a, b) => nameOf(a).localeCompare(nameOf(b)));
  return (
    <View style={styles.group}>
      <Field
        label="Find a card in this binder"
        value={typed}
        onChange={(text) => {
          setTyped(text);
          setShown(LISTED);
        }}
      />
      {found.length === 0 ? <Muted>No card here has that name.</Muted> : null}
      <View role="list" aria-label="Cards in the binder" style={styles.group}>
        {found.slice(0, shown).map((one) => (
          <View key={keyOf(one.card)} role="listitem" style={styles.row}>
            <CardImage id={one.card.printingId} />
            <View style={styles.words}>
              <Text style={styles.name}>{nameOf(one)}</Text>
              <Details one={one} />
            </View>
          </View>
        ))}
      </View>
      {found.length > shown ? (
        <Row>
          <Button
            label={`Show more (${found.length - shown} left)`}
            onPress={() => setShown(shown + LISTED)}
          />
        </Row>
      ) : null}
    </View>
  );
}

const styles = StyleSheet.create({
  page: { gap: 20 },
  about: {
    flexDirection: "row",
    flexWrap: "wrap",
    alignItems: "center",
    gap: 16,
    padding: 20,
    borderRadius: 20,
    backgroundColor: colors.surface,
  },
  words: { flexGrow: 1, flexShrink: 1, flexBasis: 160, gap: 4 },
  eyebrow: { fontFamily: fonts.bodySemibold, fontSize: 12, letterSpacing: 2, color: colors.muted },
  title: { fontFamily: fonts.display, fontSize: 28, color: colors.text },
  by: { fontFamily: fonts.bodySemibold, fontSize: 14, color: colors.text },
  group: { gap: GAP },
  where: { fontFamily: fonts.bodyMedium, fontSize: 14, color: colors.text },
  pockets: { flexDirection: "row", gap: GAP },
  empty: { borderRadius: 6, borderWidth: 1, borderColor: colors.border, borderStyle: "dashed" },
  pocket: { gap: 4, alignItems: "center", padding: 2, borderRadius: 8 },
  picked: { backgroundColor: colors.border },
  small: { fontFamily: fonts.body, fontSize: 12, color: colors.text },
  close: { flexDirection: "row", flexWrap: "wrap", gap: 16 },
  price: { fontFamily: fonts.bodySemibold, fontSize: 14, color: colors.text },
  row: { flexDirection: "row", alignItems: "center", gap: 12 },
  name: { fontFamily: fonts.bodySemibold, fontSize: 15, color: colors.text },
});
