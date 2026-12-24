import type { CopyState, DeckLayout } from "@mtg/core";
import type { BinderId, BoxId, DeckId } from "@mtg/protocol";
import { useState } from "react";
import { Pressable, ScrollView, StyleSheet, Text, View } from "react-native";
import { SafeAreaView } from "react-native-safe-area-context";
import { colors, fonts } from "../theme.ts";
import { useAccount } from "../account-context.tsx";
import { CardImage } from "../card-image.tsx";
import { useCardNames } from "../use-card-names.ts";
import { CardSearch } from "./CardSearch.tsx";
import { DeckButton } from "./decks/DeckButton.tsx";
import { DeckView } from "./decks/DeckView.tsx";
import { FIRST_LAYOUT } from "./decks/layouts.tsx";
import { ExportPanel } from "./ExportPanel.tsx";
import { ImportPanel } from "./import/ImportPanel.tsx";
import { NewDeck } from "./decks/NewDeck.tsx";
import { CardPanel } from "./places/CardPanel.tsx";
import type { Removed } from "./places/LeavePanel.tsx";
import { RefusedNotice } from "./RefusedNotice.tsx";
import { UndoNotice } from "./UndoNotice.tsx";
import { NewPlace } from "./places/NewPlace.tsx";
import { BinderView, BoxView } from "./places/PlaceView.tsx";
import { Button, Heading, Muted, Panel, Row } from "./places/ui.tsx";
import { useVault } from "../vault-context.tsx";

type Open =
  | { kind: "binder"; id: BinderId }
  | { kind: "box"; id: BoxId }
  | { kind: "deck"; id: DeckId }
  | null;

/** Unfiled cards drawn at a time: an import can leave thousands there (mtg-e3t.37). */
const UNFILED_STEP = 50;

/**
 * Collection home (canvas "Mobile · Collection home"). Unfiled and its cards,
 * add by search (tracer 6: the real card list), binders and boxes, and each
 * card's panel: move it, or take it out of the collection (tracer 7).
 * A plain functional layout until the app shell and the page-turning binder.
 */
export function VaultScreen() {
  const { vault } = useVault();

  const [creating, setCreating] = useState(false);
  const [creatingDeck, setCreatingDeck] = useState(false);
  const [open, setOpen] = useState<Open>(null);
  const [opened, setOpened] = useState<CopyState | null>(null);
  const [removed, setRemoved] = useState<Removed | null>(null);
  // Folded only until the page reloads (mtg-e3t.18).
  const [unfiledOpen, setUnfiledOpen] = useState(true);
  const [unfiledShown, setUnfiledShown] = useState(UNFILED_STEP);
  // Each deck's view, kept only until the page reloads: no event (tracer 8g).
  const [layouts, setLayouts] = useState<ReadonlyMap<DeckId, DeckLayout>>(new Map());
  const nameOf = useCardNames(vault.copies().map((copy) => copy.printingId));

  const unfiledCards = vault.copiesAt({ kind: "unfiled" });
  const unfiled = unfiledCards.length;
  // Cards received in trades wait here until filed (decision mtg-i1y.36).
  const fromTrade = vault.copiesAt({ kind: "from-trade" });
  const countIn = (place: { kind: "binder"; id: BinderId } | { kind: "box"; id: BoxId }) =>
    vault
      .copies()
      .filter((c) =>
        place.kind === "binder"
          ? c.location.kind === "binder" && c.location.binderId === place.id
          : c.location.kind === "box" && c.location.boxId === place.id,
      ).length;

  const openDeck = open?.kind === "deck" ? vault.decks().find((d) => d.id === open.id) : undefined;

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

      <ScrollView contentContainerStyle={styles.content} keyboardShouldPersistTaps="handled">
        <RefusedNotice />

        {removed ? (
          <UndoNotice key={removed.key} removed={removed} onClose={() => setRemoved(null)} />
        ) : null}

        {opened ? (
          <CardPanel
            key={opened.id}
            copy={opened}
            nameOf={nameOf}
            onDone={() => setOpened(null)}
            onRemoved={setRemoved}
          />
        ) : null}

        <Pressable
          style={[styles.card, styles.unfiled]}
          role="button"
          accessibilityLabel={`Unfiled: ${unfiled} ${unfiled === 1 ? "card" : "cards"}`}
          aria-expanded={unfiledOpen}
          onPress={() => setUnfiledOpen((shown) => !shown)}
        >
          <View>
            <Text style={styles.stat}>{unfiled}</Text>
            <Text style={styles.muted}>Unfiled</Text>
          </View>
          <Text style={styles.muted}>{unfiledOpen ? "Hide" : "Show"}</Text>
        </Pressable>

        {unfiledOpen && unfiledCards.length > 0 ? (
          <View style={styles.list}>
            {unfiledCards.slice(0, unfiledShown).map((copy) => (
              <View key={copy.id} style={styles.row}>
                <CardImage id={copy.printingId} />
                <Text style={[styles.name, styles.rowText]}>{nameOf(copy.printingId)}</Text>
                <Button
                  label="Open"
                  name={`Open ${nameOf(copy.printingId)} in Unfiled`}
                  onPress={() => setOpened(copy)}
                />
              </View>
            ))}
            {unfiled > unfiledShown ? (
              <Row>
                <Muted>{`${unfiledShown} of ${unfiled} shown`}</Muted>
                <Button
                  label={`Show ${Math.min(UNFILED_STEP, unfiled - unfiledShown)} more`}
                  name={`Show ${Math.min(UNFILED_STEP, unfiled - unfiledShown)} more unfiled cards`}
                  onPress={() => setUnfiledShown((shown) => shown + UNFILED_STEP)}
                />
              </Row>
            ) : null}
          </View>
        ) : null}

        {fromTrade.length > 0 ? (
          <Panel>
            <Heading>{`From Trade · ${fromTrade.length}`}</Heading>
            {fromTrade.map((copy) => (
              <View key={copy.id} style={styles.row}>
                <CardImage id={copy.printingId} />
                <Text style={[styles.name, styles.rowText]}>{nameOf(copy.printingId)}</Text>
                <Button
                  label="Open"
                  name={`Open ${nameOf(copy.printingId)} in From Trade`}
                  onPress={() => setOpened(copy)}
                />
              </View>
            ))}
          </Panel>
        ) : null}

        <CardSearch />

        <Panel>
          <Heading>Your places</Heading>
          {vault.binders().length === 0 && vault.boxes().length === 0 ? (
            <Muted>No binders or boxes yet.</Muted>
          ) : null}
          <Row>
            {vault.binders().map((binder) => (
              <Button
                key={binder.id}
                label={`${binder.name} · ${countIn({ kind: "binder", id: binder.id })}`}
                name={`Open binder ${binder.name}`}
                selected={open?.id === binder.id}
                onPress={() => setOpen({ kind: "binder", id: binder.id })}
              />
            ))}
            {vault.boxes().map((box) => (
              <Button
                key={box.id}
                label={`${box.name} · ${countIn({ kind: "box", id: box.id })}`}
                name={`Open box ${box.name}`}
                selected={open?.id === box.id}
                onPress={() => setOpen({ kind: "box", id: box.id })}
              />
            ))}
          </Row>
          {creating ? null : (
            <Row>
              <Button label="New binder or box" onPress={() => setCreating(true)} />
            </Row>
          )}
        </Panel>

        {creating ? <NewPlace onDone={() => setCreating(false)} /> : null}

        <Panel>
          <Heading>Your decks</Heading>
          {vault.decks().length === 0 ? <Muted>No decks yet.</Muted> : null}
          <Row>
            {vault.decks().map((deck) => (
              <DeckButton
                key={deck.id}
                deck={deck}
                selected={open?.id === deck.id}
                onPress={() => setOpen({ kind: "deck", id: deck.id })}
              />
            ))}
          </Row>
          {creatingDeck ? null : (
            <Row>
              <Button label="New deck" onPress={() => setCreatingDeck(true)} />
            </Row>
          )}
        </Panel>

        {creatingDeck ? (
          <NewDeck
            onCreated={(id) => {
              setCreatingDeck(false);
              setOpen({ kind: "deck", id });
            }}
            onCancel={() => setCreatingDeck(false)}
          />
        ) : null}

        {openDeck ? (
          <DeckView
            key={openDeck.id}
            deck={openDeck}
            nameOf={nameOf}
            onOpen={setOpened}
            onClose={() => setOpen(null)}
            layout={layouts.get(openDeck.id) ?? FIRST_LAYOUT}
            onLayout={(layout) => setLayouts((all) => new Map(all).set(openDeck.id, layout))}
          />
        ) : null}
        {open?.kind === "binder" ? (
          <BinderView
            key={open.id}
            vault={vault}
            binderId={open.id}
            nameOf={nameOf}
            onOpen={setOpened}
            onClose={() => setOpen(null)}
          />
        ) : null}
        {open?.kind === "box" ? (
          <BoxView
            vault={vault}
            boxId={open.id}
            nameOf={nameOf}
            onOpen={setOpened}
            onClose={() => setOpen(null)}
          />
        ) : null}

        <ImportPanel onDeck={(id) => setOpen({ kind: "deck", id })} />
        <ExportPanel />
      </ScrollView>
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
  screen: { flex: 1, backgroundColor: colors.ground, paddingHorizontal: 20 },
  content: { gap: 14, paddingBottom: 40 },
  list: { gap: 2 },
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
  unfiled: { flexDirection: "row", alignItems: "center", justifyContent: "space-between" },
  stat: { fontFamily: fonts.display, fontSize: 24, color: colors.text },
  muted: { fontFamily: fonts.body, fontSize: 12, color: colors.muted },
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
});
