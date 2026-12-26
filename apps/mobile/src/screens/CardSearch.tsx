import { isVaultError, priceSourceFor, shownPrice } from "@mtg/core";
import type { CatalogStatus } from "@mtg/core";
import type { CardPrinting, CopyAttributes, OracleId, PriceMarket } from "@mtg/protocol";
import { useEffect, useRef, useState } from "react";
import { StyleSheet, Text, TextInput, View } from "react-native";
import { CardImage } from "../card-image.tsx";
import { formatMoney } from "../money.ts";
import { deviceRegion } from "../region";
import { useSession } from "../shell/session.tsx";
import { colors, fonts } from "../theme.ts";
import { useVault } from "../vault-context.tsx";
import { AttributeChoices, describeAttributes } from "./places/copy-details.tsx";
import { DestinationPicker } from "./places/DestinationPicker.tsx";
import { describeLocation, destinationName } from "./places/describe.ts";
import { Button, Muted, Row } from "./places/ui.tsx";

/** Where a found card goes instead of the chosen destination: e.g. the list of cards received in a trade. */
export interface SearchTarget {
  /** As the Add buttons name it: "Add Sol Ring (CMM) to <name>". */
  name: string;
  /** `named` when the user chose this very printing from the card's others. */
  pick: (printing: CardPrinting, named: boolean) => void;
}

/**
 * Find a card and add it to the destination chosen for searched cards
 * (decisions mtg-i1y.75, .88; Unfiled by default), or hand it to `into`: each
 * card shows once, as its default printing; "More printings" lists the others, and any of them can be added. Each printing shows its
 * price from the source the device's region picks (mtg-i1y.51, .78, .82).
 * Adding shows where new cards go, and the finish, condition and language they
 * get; the destination is remembered (tracer F1), the details hold until the page reloads (tracer C1, mtg-i1y.82).
 */
export function CardSearch(props: { label?: string; into?: SearchTarget }) {
  const label = props.label ?? "Search cards";
  const { vault, catalog, run, catalogStatus } = useVault();
  const target = props.into?.name ?? destinationName(vault, vault.destinationFor("search"));
  const [query, setQuery] = useState("");
  const [results, setResults] = useState<CardPrinting[]>([]);
  const [open, setOpen] = useState<{ card: OracleId; printings: CardPrinting[] } | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [added, setAdded] = useState<string | null>(null);
  const latestQuery = useRef("");
  const [source] = useState(() => priceSourceFor(deviceRegion()));
  // This session's defaults for new cards (mtg-i1y.82): kept in memory only, never stored.
  const { newCopy: defaults, setNewCopy: setDefaults } = useSession();

  async function search(text: string) {
    setQuery(text);
    latestQuery.current = text;
    const found = await catalog.searchByName(text);
    if (latestQuery.current === text) {
      setResults(found);
      setOpen(null);
    }
  }

  // A search typed before the card list arrived runs again once it is here.
  const listVersion = catalogStatus.state === "ready" ? catalogStatus.version : null;
  useEffect(() => {
    const text = latestQuery.current;
    if (listVersion === null || text.trim() === "") return;
    let live = true;
    void catalog.searchByName(text).then((found) => {
      if (live && latestQuery.current === text) setResults(found);
    });
    return () => {
      live = false;
    };
  }, [catalog, listVersion]);

  async function toggle(card: CardPrinting) {
    if (open?.card === card.oracleId) return setOpen(null);
    setOpen({ card: card.oracleId, printings: await catalog.printingsOf(card.oracleId) });
  }

  async function add(printing: CardPrinting, named = false) {
    setError(null);
    setAdded(null);
    if (props.into) return props.into.pick(printing, named);
    try {
      const at = await run(async (v) => {
        const to = v.destinationFor("search");
        return v.whereIs(await v.addCopy({ printingId: printing.id, attributes: defaults, to }));
      });
      // The Unfiled pile shows its own new cards; elsewhere, say where the card belongs.
      if (at.kind !== "unfiled") setAdded(`${printing.name} is in ${describeLocation(vault, at)}.`);
    } catch (e) {
      if (isVaultError(e)) setError(e.message);
      else throw e;
    }
  }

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
            {expanded ? (
              <View
                role="list"
                accessibilityLabel={`Printings of ${card.name}`}
                style={styles.printings}
              >
                {open.printings.map((printing) => (
                  <View key={printing.id} role="listitem" style={styles.row}>
                    <CardImage id={printing.id} />
                    <Text style={[styles.rowText, styles.muted]}>
                      {`${edition(printing)} · ${printing.releasedAt.slice(0, 4)}`}
                      {printing.id === card.id ? " · default" : ""}
                    </Text>
                    <Price printing={printing} source={source} />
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
 * ("$12.50 foil"). Nothing when the source has no price (never 0).
 */
function Price({ printing, source }: { printing: CardPrinting; source: PriceMarket }) {
  const price = shownPrice(printing, source);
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
  error: { fontFamily: fonts.body, color: colors.danger, fontSize: 13 },
});
