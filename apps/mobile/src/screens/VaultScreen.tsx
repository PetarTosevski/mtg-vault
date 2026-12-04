import { isVaultError } from "@mtg/core";
import type { CardPrinting } from "@mtg/protocol";
import { useRef, useState } from "react";
import { FlatList, Pressable, StyleSheet, Text, TextInput, View } from "react-native";
import { SafeAreaView } from "react-native-safe-area-context";
import { colors, fonts } from "../theme.ts";
import { useAccount } from "../account-context.tsx";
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
      <View style={styles.header}>
        <View>
          <Text style={styles.eyebrow}>Your vault</Text>
          <Text role="heading" style={styles.title}>
            Collection
          </Text>
        </View>
        <SignOut />
      </View>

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

/**
 * Sign out (decision mtg-i1y.67). Lives in the header until the Me tab exists.
 * Unsent changes are tried first; if some still cannot go up, it asks before
 * erasing them with the rest of this device's copy.
 */
function SignOut() {
  const account = useAccount();
  const [state, setState] = useState<
    { kind: "idle" | "busy" } | { kind: "confirm"; pending: number }
  >({
    kind: "idle",
  });

  async function start() {
    setState({ kind: "busy" });
    const pending = await account.pendingChanges().catch(() => 0);
    if (pending > 0) setState({ kind: "confirm", pending });
    else await account.signOut();
  }

  if (state.kind === "confirm") {
    const changes = state.pending === 1 ? "1 change" : `${state.pending} changes`;
    return (
      <View style={styles.confirm}>
        <Text role="alert" style={styles.confirmText}>
          {changes} on this device haven't reached your account yet. Signing out now erases them.
          Stay signed in and connect to the internet, and they'll send on their own.
        </Text>
        <View style={styles.confirmActions}>
          <Pressable
            role="button"
            onPress={() => setState({ kind: "idle" })}
            style={styles.secondary}
          >
            <Text style={styles.secondaryText}>Stay signed in</Text>
          </Pressable>
          <Pressable role="button" onPress={() => void account.signOut()} style={styles.danger}>
            <Text style={styles.dangerText}>Sign out anyway</Text>
          </Pressable>
        </View>
      </View>
    );
  }
  return (
    <Pressable
      role="button"
      accessibilityState={{ disabled: state.kind === "busy", busy: state.kind === "busy" }}
      disabled={state.kind === "busy"}
      onPress={() => void start()}
      style={styles.signOut}
    >
      <Text style={styles.signOutText}>{state.kind === "busy" ? "Signing out…" : "Sign out"}</Text>
    </Pressable>
  );
}

const styles = StyleSheet.create({
  header: {
    flexDirection: "row",
    justifyContent: "space-between",
    alignItems: "flex-end",
    gap: 12,
    flexWrap: "wrap",
  },
  signOut: { minHeight: 44, justifyContent: "center", paddingHorizontal: 4 },
  signOutText: { fontFamily: fonts.bodyMedium, color: colors.accent, fontSize: 14 },
  confirm: {
    width: "100%",
    padding: 14,
    gap: 10,
    borderRadius: 14,
    backgroundColor: colors.surface,
    borderWidth: 1,
    borderColor: colors.danger,
  },
  confirmText: { fontFamily: fonts.body, color: colors.text, fontSize: 14 },
  confirmActions: { flexDirection: "row", flexWrap: "wrap", gap: 10, justifyContent: "flex-end" },
  secondary: {
    minHeight: 44,
    paddingHorizontal: 14,
    justifyContent: "center",
    borderRadius: 10,
    borderWidth: 1,
    borderColor: colors.border,
  },
  secondaryText: { fontFamily: fonts.bodyMedium, color: colors.text, fontSize: 14 },
  danger: {
    minHeight: 44,
    paddingHorizontal: 14,
    justifyContent: "center",
    borderRadius: 10,
    backgroundColor: colors.danger,
  },
  dangerText: { fontFamily: fonts.bodySemibold, color: colors.ground, fontSize: 14 },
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
