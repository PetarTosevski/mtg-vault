import { isVaultError } from "@mtg/core";
import type { CatalogStatus } from "@mtg/core";
import type { CardPrinting, OracleId } from "@mtg/protocol";
import { useEffect, useRef, useState } from "react";
import { StyleSheet, Text, TextInput, View } from "react-native";
import { CardImage } from "../card-image.tsx";
import { colors, fonts } from "../theme.ts";
import { useVault } from "../vault-context.tsx";
import { Button } from "./places/ui.tsx";

const NEW_COPY = { finish: "nonfoil", condition: "NM", language: "en" } as const;

/**
 * Find a card and add it to Unfiled (decision mtg-i1y.75): each card shows
 * once, as its default printing; "More printings" lists the others, and any
 * of them can be added.
 */
export function CardSearch() {
  const { catalog, run, catalogStatus } = useVault();
  const [query, setQuery] = useState("");
  const [results, setResults] = useState<CardPrinting[]>([]);
  const [open, setOpen] = useState<{ card: OracleId; printings: CardPrinting[] } | null>(null);
  const [error, setError] = useState<string | null>(null);
  const latestQuery = useRef("");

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

  async function add(printing: CardPrinting) {
    setError(null);
    try {
      await run((v) => v.addCopy({ printingId: printing.id, attributes: NEW_COPY }));
    } catch (e) {
      if (isVaultError(e)) setError(e.message);
      else throw e;
    }
  }

  return (
    <View style={styles.search}>
      <TextInput
        accessibilityLabel="Search cards"
        placeholder="Search cards"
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
              <Button
                label={expanded ? "Fewer" : "Printings"}
                name={`${expanded ? "Hide" : "More"} printings of ${card.name}`}
                selected={expanded}
                onPress={() => void toggle(card)}
              />
              <Button
                label="Add"
                kind="primary"
                name={`Add ${card.name} (${card.set.toUpperCase()}) to Unfiled`}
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
                    <Button
                      label="Add"
                      name={`Add ${printing.name} (${printing.set.toUpperCase()} ${printing.collectorNumber}) to Unfiled`}
                      onPress={() => void add(printing)}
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

const edition = (p: CardPrinting) => `${p.set.toUpperCase()} · #${p.collectorNumber}`;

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
  row: { minHeight: 54, flexDirection: "row", alignItems: "center", gap: 10 },
  rowText: { flex: 1, gap: 2 },
  printings: { gap: 4, paddingLeft: 12 },
  name: { fontFamily: fonts.bodyMedium, fontSize: 14, color: colors.text },
  muted: { fontFamily: fonts.body, fontSize: 12, color: colors.muted },
  error: { fontFamily: fonts.body, color: colors.danger, fontSize: 13 },
});
