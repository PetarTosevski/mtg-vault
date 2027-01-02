import { cheapestPrinting, isVaultError, readCardQuery, shownPrice } from "@mtg/core";
import type { CardCatalog, CatalogStatus } from "@mtg/core";
import type {
  CardPrinting,
  CopyAttributes,
  CopyId,
  Location,
  OracleId,
  PriceMarket,
} from "@mtg/protocol";
import { useEffect, useRef, useState } from "react";
import { StyleSheet, Text, TextInput, View } from "react-native";
import { CardImage } from "../card-image.tsx";
import { formatMoney } from "../money.ts";
import { useSession } from "../shell/session.tsx";
import { colors, fonts } from "../theme.ts";
import { usePrintings } from "../use-printings.ts";
import { usePriceSource } from "../use-worth.ts";
import { useVault } from "../vault-context.tsx";
import { AttributeChoices, describeAttributes } from "./places/copy-details.tsx";
import { DestinationPicker } from "./places/DestinationPicker.tsx";
import { describeLocation, destinationName } from "./places/describe.ts";
import { Suggestions } from "./places/Suggestions.tsx";
import { Button, Muted, Row } from "./places/ui.tsx";

/** Where a found card goes instead of the chosen destination: e.g. the list of cards received in a trade. */
export interface SearchTarget {
  /** As the Add buttons name it: "Add Sol Ring (CMM) to <name>". */
  name: string;
  /** `named` when the user chose this very printing from the card's others. */
  pick: (printing: CardPrinting, named: boolean) => void;
}

/** What the typed text finds in the card list, and the parts of it that were not understood. */
async function find(catalog: CardCatalog, text: string, only = "") {
  const query = readCardQuery(`${text} ${only}`);
  return { found: await catalog.search(query), unread: query.unread };
}

/**
 * Find a card and add it to the destination chosen for searched cards
 * (decisions mtg-i1y.75, .88; Unfiled by default), or hand it to `into`: each
 * card shows once, as its default printing; "More printings" lists the others, and any of them can be added. Each printing shows its
 * price from the source the device's region picks (mtg-i1y.51, .78, .82).
 * Adding shows where new cards go, and the finish, condition and language they
 * get; the destination is remembered (tracer F1), the details hold until the page reloads (tracer C1, mtg-i1y.82).
 * The search reads the query language of the user's own cards, without the
 * keys about a copy (tracer S1c): "t:goblin mv<=2" as well as a name. Each
 * card says how many copies of it the user owns. `text` and `onText` let the
 * caller keep what is typed.
 */
export function CardSearch(props: {
  label?: string;
  into?: SearchTarget;
  /** Query text every search also carries, e.g. "t:token" to find tokens alone. */
  only?: string;
  text?: string;
  onText?: (text: string) => void;
}) {
  const label = props.label ?? "Search cards";
  const { only } = props;
  const { vault, catalog, run, catalogStatus } = useVault();
  const target = props.into?.name ?? destinationName(vault, vault.destinationFor("search"));
  const [typed, setTyped] = useState("");
  const query = props.text ?? typed;
  const [results, setResults] = useState<CardPrinting[]>([]);
  const [unread, setUnread] = useState<readonly string[]>([]);
  const [open, setOpen] = useState<{ card: OracleId; printings: CardPrinting[] } | null>(null);
  /** The printings listed cheapest first, instead of newest first (decision mtg-i1y.118). */
  const [cheapFirst, setCheapFirst] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [added, setAdded] = useState<string | null>(null);
  /** The card just added to Unfiled, while it is offered the places that fit it (tracer F3). */
  const [fresh, setFresh] = useState<{ id: CopyId; name: string } | null>(null);
  const latestQuery = useRef(query);
  const owned = useOwnedCounts();
  const source = usePriceSource();
  // This session's defaults for new cards (mtg-i1y.82): kept in memory only, never stored.
  const { newCopy: defaults, setNewCopy: setDefaults } = useSession();

  async function search(text: string) {
    setTyped(text);
    props.onText?.(text);
    latestQuery.current = text;
    const { found, unread: left } = await find(catalog, text, only);
    if (latestQuery.current === text) {
      setResults(found);
      setUnread(left);
      setOpen(null);
    }
  }

  // A search typed before the card list arrived, or before this search was shown, runs once it can.
  const listVersion = catalogStatus.state === "ready" ? catalogStatus.version : null;
  useEffect(() => {
    const text = latestQuery.current;
    if (listVersion === null || text.trim() === "") return;
    let live = true;
    void find(catalog, text, only).then(({ found, unread: left }) => {
      if (!live || latestQuery.current !== text) return;
      setResults(found);
      setUnread(left);
    });
    return () => {
      live = false;
    };
  }, [catalog, listVersion, only]);

  async function toggle(card: CardPrinting) {
    if (open?.card === card.oracleId) return setOpen(null);
    setOpen({ card: card.oracleId, printings: await catalog.printingsOf(card.oracleId) });
  }

  async function add(printing: CardPrinting, named = false) {
    setError(null);
    setAdded(null);
    setFresh(null);
    if (props.into) return props.into.pick(printing, named);
    try {
      const { id, at } = await run(async (v) => {
        const to = v.destinationFor("search");
        const copyId = await v.addCopy({ printingId: printing.id, attributes: defaults, to });
        return { id: copyId, at: v.whereIs(copyId) };
      });
      // The Unfiled pile shows its own new cards; elsewhere, say where the card belongs.
      if (at.kind !== "unfiled") setAdded(`${printing.name} is in ${describeLocation(vault, at)}.`);
      else setFresh({ id, name: printing.name });
    } catch (e) {
      if (isVaultError(e)) setError(e.message);
      else throw e;
    }
  }

  async function file(card: { id: CopyId; name: string }, to: Location) {
    setError(null);
    try {
      await run((v) => v.moveCopy(card.id, to));
      setFresh(null);
      setAdded(`${card.name} is in ${describeLocation(vault, to)}.`);
    } catch (e) {
      if (isVaultError(e)) setError(e.message);
      else throw e;
    }
  }
  const freshCopy = fresh ? vault.copy(fresh.id) : undefined;

  return (
    <View style={styles.search}>
      {props.into ? null : (
        <>
          <NewCardDefaults value={defaults} onChange={setDefaults} />
          <DestinationPicker intake="search" />
        </>
      )}
      <TextInput
        accessibilityLabel={label}
        placeholder={label}
        placeholderTextColor={colors.muted}
        value={query}
        onChangeText={(text) => void search(text)}
        style={styles.input}
        autoCorrect={false}
      />
      <CatalogNotice status={catalogStatus} />
      {unread.length > 0 ? (
        <Text role="status" style={styles.unread}>
          {`Not understood, so left out: ${unread.join(" ")}`}
        </Text>
      ) : null}
      {error ? (
        <Text role="alert" style={styles.error}>
          {error}
        </Text>
      ) : null}
      {added ? (
        <Text role="status" style={styles.muted}>
          {added}
        </Text>
      ) : null}
      {fresh && freshCopy ? (
        <Suggestions
          copy={freshCopy}
          name={fresh.name}
          title={`${fresh.name} is in Unfiled. It could go to:`}
          moveTo={(to) => void file(fresh, to)}
        />
      ) : null}
      {query.trim() && results.length === 0 && catalogStatus.state === "ready" ? (
        <Text style={styles.muted}>No cards match “{query.trim()}”.</Text>
      ) : null}
      {results.map((card) => {
        const expanded = open?.card === card.oracleId;
        return (
          <View key={card.oracleId} style={styles.result}>
            <View style={styles.row}>
              <CardImage id={card.id} />
              <View style={styles.rowText}>
                <Text style={styles.name}>{card.name}</Text>
                <Text style={styles.muted}>{edition(card)}</Text>
                {owned.get(card.oracleId) ? (
                  <Text style={styles.muted}>{`You own ${owned.get(card.oracleId)}`}</Text>
                ) : null}
              </View>
              <Price printing={card} source={source} />
              <Button
                label={expanded ? "Fewer" : "Printings"}
                name={`${expanded ? "Hide" : "More"} printings of ${card.name}`}
                selected={expanded}
                onPress={() => void toggle(card)}
              />
              <Button
                label="Add"
                kind="primary"
                name={`Add ${card.name} (${card.set.toUpperCase()}) to ${target}`}
                onPress={() => void add(card)}
              />
            </View>
            {expanded && open.printings.length > 1 ? (
              <Row>
                <Button
                  label="Cheapest first"
                  name={`List the printings of ${card.name} cheapest first`}
                  selected={cheapFirst}
                  onPress={() => setCheapFirst(!cheapFirst)}
                />
              </Row>
            ) : null}
            {expanded ? (
              <View
                role="list"
                accessibilityLabel={`Printings of ${card.name}`}
                style={styles.printings}
              >
                {(cheapFirst ? byPrice(open.printings, source) : open.printings).map((printing) => (
                  <View key={printing.id} role="listitem" style={styles.row}>
                    <CardImage id={printing.id} />
                    <Text style={[styles.rowText, styles.muted]}>
                      {`${edition(printing)} · ${printing.releasedAt.slice(0, 4)}`}
                      {printing.id === card.id ? " · default" : ""}
                      {printing.id === cheapestPrinting(open.printings, source)?.printing.id
                        ? " · cheapest"
                        : ""}
                    </Text>
                    <Price printing={printing} source={source} lowest={cheapFirst} />
                    <Button
                      label="Add"
                      name={`Add ${printing.name} (${printing.set.toUpperCase()} ${printing.collectorNumber}) to ${target}`}
                      onPress={() => void add(printing, true)}
                    />
                  </View>
                ))}
              </View>
            ) : null}
          </View>
        );
      })}
    </View>
  );
}

/** How many copies of each card the user owns, whatever the printing. */
function useOwnedCounts(): ReadonlyMap<OracleId, number> {
  const { vault } = useVault();
  const copies = vault.copies();
  const printings = usePrintings(copies.map((copy) => copy.printingId));
  const counts = new Map<OracleId, number>();
  for (const copy of copies) {
    const card = printings?.get(copy.printingId)?.oracleId;
    if (card) counts.set(card, (counts.get(card) ?? 0) + 1);
  }
  return counts;
}

/** What new cards are added as, and the choices to change it for this session. */
function NewCardDefaults(props: {
  value: CopyAttributes;
  onChange: (value: CopyAttributes) => void;
}) {
  const [open, setOpen] = useState(false);
  return (
    <View style={styles.defaults}>
      <Row>
        <Muted>{`New cards: ${describeAttributes(props.value)}`}</Muted>
        <Button
          label={open ? "Done" : "Change"}
          name={open ? "Done choosing what new cards are" : "Change what new cards are"}
          selected={open}
          onPress={() => setOpen((shown) => !shown)}
        />
      </Row>
      {open ? (
        <AttributeChoices
          value={props.value}
          onChange={props.onChange}
          name={(_, label) => `New cards: ${label}`}
        />
      ) : null}
    </View>
  );
}

const edition = (p: CardPrinting) => `${p.set.toUpperCase()} · #${p.collectorNumber}`;

/**
 * A printing's price: non-foil, else foil or etched, which it then says
 * ("$12.50 foil"); with `lowest`, its cheapest finish. Nothing when the
 * source has no price (never 0).
 */
function Price(props: { printing: CardPrinting; source: PriceMarket; lowest?: boolean }) {
  const { printing, source } = props;
  const price = props.lowest
    ? cheapestPrinting([printing], source)?.price
    : shownPrice(printing, source);
  if (!price) return null;
  const finish = price.finish === "nonfoil" ? "" : ` ${price.finish}`;
  return <Text style={styles.price}>{`${formatMoney(price)}${finish}`}</Text>;
}

/** Why a search may find nothing yet: the card list is still on its way. */
function CatalogNotice({ status }: { status: CatalogStatus }) {
  if (status.state === "ready") return null;
  const text =
    status.state === "downloading"
      ? `Downloading the card list (${(status.bytes / 1e6).toFixed(1)} MB)… Search works once it is here.`
      : "The card list has not downloaded yet. It downloads by itself when you are online.";
  return (
    <Text role="status" style={styles.muted}>
      {text}
    </Text>
  );
}

const styles = StyleSheet.create({
  search: { gap: 8 },
  defaults: { gap: 6 },
  input: {
    height: 44,
    paddingHorizontal: 14,
    borderRadius: 12,
    backgroundColor: colors.surface,
    borderWidth: 1,
    borderColor: colors.border,
    color: colors.text,
    fontFamily: fonts.body,
    fontSize: 14,
  },
  result: { borderBottomWidth: 1, borderBottomColor: colors.border, paddingVertical: 6, gap: 6 },
  row: {
    minHeight: 54,
    flexDirection: "row",
    // In a narrow column the buttons go below the name instead of squeezing it away.
    flexWrap: "wrap",
    alignItems: "center",
    gap: 10,
  },
  rowText: { flexGrow: 1, flexShrink: 1, flexBasis: 60, gap: 2 },
  printings: { gap: 4, paddingLeft: 12 },
  name: { fontFamily: fonts.bodyMedium, fontSize: 14, color: colors.text },
  price: { fontFamily: fonts.bodyMedium, fontSize: 13, color: colors.text },
  muted: { fontFamily: fonts.body, fontSize: 12, color: colors.muted },
  unread: { fontFamily: fonts.body, fontSize: 13, color: colors.text },
  error: { fontFamily: fonts.body, color: colors.danger, fontSize: 13 },
});

/** Printings from the cheapest at the source (in any finish) to the dearest; those without a price last. */
function byPrice(printings: readonly CardPrinting[], source: PriceMarket): CardPrinting[] {
  const cost = (printing: CardPrinting) =>
    cheapestPrinting([printing], source)?.price.amount ?? Number.POSITIVE_INFINITY;
  return [...printings].sort((a, b) => cost(a) - cost(b));
}
