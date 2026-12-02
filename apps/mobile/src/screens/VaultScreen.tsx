import { isVaultError } from "@mtg/core";
import type { CardPrinting } from "@mtg/protocol";
import { useRef, useState } from "react";
import { FlatList, Pressable, StyleSheet, Text, TextInput, View } from "react-native";
import { SafeAreaView } from "react-native-safe-area-context";
import { colors, fonts } from "../theme.ts";
import { useVault } from "../vault-context.tsx";

const NEW_COPY = { finish: "nonfoil", condition: "NM", language: "en" } as const;

/** Collection home (canvas "Mobile · Collection home"), tracer 2 slice: Unfiled count + add by search. */
export function VaultScreen() {
  const { vault, catalog, run } = useVault();
  const [query, setQuery] = useState("");
  const [results, setResults] = useState<CardPrinting[]>([]);
  const [error, setError] = useState<string | null>(null);
  const latestQuery = useRef("");

  const unfiled = vault.copiesAt({ kind: "unfiled" }).length;

  async function search(text: string) {
    setQuery(text);
    latestQuery.current = text;
    const found = await catalog.searchByName(text);
    if (latestQuery.current === text) setResults(found);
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
    <SafeAreaView style={styles.screen}>
      <Text style={styles.eyebrow}>Your vault</Text>
      <Text role="heading" style={styles.title}>
        Collection
      </Text>

      <View
        style={styles.card}
        // A labelled group: a label on an element with no role is ignored by screen readers.
        role="group"
        accessible
        accessibilityLabel={`Unfiled: ${unfiled} ${unfiled === 1 ? "card" : "cards"}`}
      >
        <Text style={styles.stat}>{unfiled}</Text>
        <Text style={styles.muted}>Unfiled</Text>
      </View>

      <TextInput
        accessibilityLabel="Search cards"
        placeholder="Search cards"
        placeholderTextColor={colors.muted}
        value={query}
        onChangeText={(text) => void search(text)}
        style={styles.input}
        autoCorrect={false}
      />

      {error ? (
        <Text role="alert" style={styles.error}>
          {error}
        </Text>
      ) : null}

      <FlatList
        data={results}
        keyExtractor={(printing) => printing.id}
        ListEmptyComponent={
          query.trim() ? (
            <Text style={styles.muted}>No cards match “{query.trim()}”.</Text>
          ) : undefined
        }
        renderItem={({ item }) => (
          <View style={styles.row}>
            <View style={styles.rowText}>
              <Text style={styles.name}>{item.name}</Text>
              <Text style={styles.muted}>
                {item.set.toUpperCase()} · {item.collectorNumber}
              </Text>
            </View>
            <Pressable
              role="button"
              accessibilityLabel={`Add ${item.name} (${item.set.toUpperCase()}) to Unfiled`}
              onPress={() => void add(item)}
              style={styles.addButton}
            >
              <Text style={styles.addText}>Add</Text>
            </Pressable>
          </View>
        )}
      />
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  screen: { flex: 1, backgroundColor: colors.ground, paddingHorizontal: 20, gap: 14 },
  eyebrow: {
    marginTop: 16,
    fontSize: 12,
    letterSpacing: 1.4,
    textTransform: "uppercase",
    color: colors.muted,
    fontFamily: fonts.body,
  },
  title: { fontFamily: fonts.display, fontSize: 30, letterSpacing: -0.3, color: colors.text },
  card: {
    padding: 16,
    borderRadius: 16,
    backgroundColor: colors.surface,
    borderWidth: 1,
    borderColor: colors.border,
  },
  stat: { fontFamily: fonts.display, fontSize: 24, color: colors.text },
  muted: { fontFamily: fonts.body, fontSize: 12, color: colors.muted },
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
  error: { fontFamily: fonts.body, color: colors.danger, fontSize: 13 },
  row: {
    minHeight: 54,
    flexDirection: "row",
    alignItems: "center",
    gap: 10,
    borderBottomWidth: 1,
    borderBottomColor: colors.border,
  },
  rowText: { flex: 1, gap: 2 },
  name: { fontFamily: fonts.bodyMedium, fontSize: 14, color: colors.text },
  addButton: {
    minHeight: 44,
    minWidth: 64,
    paddingHorizontal: 14,
    borderRadius: 10,
    backgroundColor: colors.accent,
    alignItems: "center",
    justifyContent: "center",
  },
  addText: { fontFamily: fonts.bodySemibold, color: colors.onAccent, fontSize: 14 },
});
