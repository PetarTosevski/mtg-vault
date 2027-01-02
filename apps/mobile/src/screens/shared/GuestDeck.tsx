import { priceSourceFor } from "@mtg/core";
import type { CatalogStatus, SyncedCatalog } from "@mtg/core";
import type { ConvexReactClient } from "convex/react";
import { useEffect, useMemo, useState } from "react";
import { ScrollView, StyleSheet, Text, View } from "react-native";
import { SafeAreaView } from "react-native-safe-area-context";
// No extension: Metro picks guest-catalog.web.ts for the web build.
import { openGuestCatalog } from "../../guest-catalog";
import { sharedLoader } from "../../load-deck.ts";
import { deviceRegion } from "../../region";
import { publicDeckLink } from "../../site.ts";
import { colors, fonts } from "../../theme.ts";
import { Button, ErrorText, Muted, Row } from "../places/ui.tsx";
import { SharedDeck } from "./SharedDeck.tsx";
import { NO_DECK, useLoadedDeck } from "./use-loaded-deck.ts";

/** The deck a public link leads to; null for any other address. */
export function sharedDeckId(path: string): string | null {
  return /^\/d\/([^/?#]+)\/?$/.exec(path)?.[1] ?? null;
}

/**
 * A public deck for someone who is not signed in (decision mtg-i1y.119): the
 * one page of the app that needs no account. The card list is downloaded as
 * for any device; the deck's own words show before it is there.
 */
export function GuestDeck(props: {
  deckId: string;
  convex: ConvexReactClient;
  /** Leaves the deck for the app's front door. */
  onEnter: () => void;
}) {
  const { convex, deckId } = props;
  const load = useMemo(() => sharedLoader(convex), [convex]);
  const deck = useLoadedDeck(load, deckId);
  const [cards, setCards] = useState<{ catalog: SyncedCatalog; status: CatalogStatus } | null>(
    null,
  );
  const [source] = useState(() => priceSourceFor(deviceRegion()));

  useEffect(() => {
    let stop = () => {};
    let live = true;
    openGuestCatalog(convex).then(
      (opened) => {
        if (!live) return opened.stop();
        const { catalog } = opened;
        setCards({ catalog, status: catalog.status });
        const unwatch = catalog.onStatus((status) => setCards({ catalog, status }));
        stop = () => {
          unwatch();
          opened.stop();
        };
      },
      (error: unknown) => console.warn("The card list could not be opened.", error),
    );
    return () => {
      live = false;
      stop();
    };
  }, [convex]);

  const enter = (
    <>
      <Muted>Made with Black Lotus: every card you own, and where it is.</Muted>
      <Row>
        <Button label="Open Black Lotus" kind="primary" onPress={props.onEnter} />
      </Row>
    </>
  );
  return (
    <SafeAreaView style={styles.app}>
      <ScrollView contentContainerStyle={styles.content}>
        {typeof deck === "string" ? (
          <View style={styles.none}>
            <Text role="heading" aria-level={1} style={styles.title}>
              Public deck
            </Text>
            {deck === "loading" ? (
              <Muted>{NO_DECK.loading}</Muted>
            ) : (
              <ErrorText>{NO_DECK[deck]}</ErrorText>
            )}
            {enter}
          </View>
        ) : cards ? (
          <SharedDeck
            deck={deck}
            catalog={cards.catalog}
            listVersion={cards.status.state === "ready" ? cards.status.version : null}
            source={source}
            footer={enter}
            link={publicDeckLink(deck.id)}
          />
        ) : (
          <Muted>Opening the card list…</Muted>
        )}
      </ScrollView>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  app: { flex: 1, backgroundColor: colors.ground },
  content: { width: "100%", maxWidth: 960, alignSelf: "center", gap: 16, padding: 16 },
  none: { gap: 12 },
  title: { fontFamily: fonts.display, fontSize: 26, color: colors.text },
});
