import { priceSourceFor } from "@mtg/core";
import type { CardCatalog, CatalogStatus, SyncedCatalog } from "@mtg/core";
import type { PriceMarket } from "@mtg/protocol";
import type { ConvexReactClient } from "convex/react";
import { useEffect, useMemo, useState } from "react";
import type { ReactNode } from "react";
import { ScrollView, StyleSheet, Text, View } from "react-native";
import { SafeAreaView } from "react-native-safe-area-context";
// No extension: Metro picks guest-catalog.web.ts for the web build.
import { openGuestCatalog } from "../../guest-catalog";
import { sharedLoader } from "../../load-deck.ts";
import type { LoadShared } from "../../load-deck.ts";
import { deviceRegion } from "../../region";
import { publicBinderLink, publicDeckLink } from "../../site.ts";
import { colors, fonts } from "../../theme.ts";
import { Button, Muted, Row } from "../places/ui.tsx";
import { SharedDeck } from "./SharedDeck.tsx";
import { NotShown } from "./NotShown.tsx";
import { SharedBinder } from "./SharedBinder.tsx";
import { useLoaded } from "./use-loaded.ts";

/** What a public link leads to. */
export interface SharedLink {
  readonly kind: "deck" | "binder";
  readonly id: string;
}

/** The deck or binder a public link leads to; null for any other address. */
export function sharedLink(path: string): SharedLink | null {
  const [, letter, id] = /^\/([db])\/([^/?#]+)\/?$/.exec(path) ?? [];
  return id ? { kind: letter === "d" ? "deck" : "binder", id } : null;
}

/** What a page shows its cards with: the card list of this device, and whose prices. */
interface Shown {
  readonly catalog: CardCatalog;
  readonly listVersion: string | null;
  readonly source: PriceMarket;
}

interface GuestProps {
  readonly load: LoadShared;
  readonly id: string;
  /** Null until the card list is open. */
  readonly shown: Shown | null;
  /** The way into the app, under what the deck or binder says of itself. */
  readonly footer: ReactNode;
}

function GuestDeck({ load, id, shown, footer }: GuestProps) {
  const deck = useLoaded(load.deck, id);
  if (typeof deck === "string") return <Missing what="deck" why={deck} footer={footer} />;
  if (!shown) return <Muted>Opening the card list…</Muted>;
  return <SharedDeck deck={deck} link={publicDeckLink(deck.id)} {...shown} footer={footer} />;
}

function GuestBinder({ load, id, shown, footer }: GuestProps) {
  const binder = useLoaded(load.binder, id);
  if (typeof binder === "string") return <Missing what="binder" why={binder} footer={footer} />;
  if (!shown) return <Muted>Opening the card list…</Muted>;
  return (
    <SharedBinder binder={binder} link={publicBinderLink(binder.id)} {...shown} footer={footer} />
  );
}

function Missing(props: {
  what: "deck" | "binder";
  why: "loading" | "missing" | "failed";
  footer: ReactNode;
}) {
  return (
    <View style={styles.none}>
      <Text role="heading" aria-level={1} style={styles.title}>
        {`Public ${props.what}`}
      </Text>
      <NotShown what={props.what} why={props.why} />
      {props.footer}
    </View>
  );
}

/**
 * A public deck or binder for someone who is not signed in (decisions
 * mtg-i1y.119, .122): the one page of the app that needs no account. The card
 * list is downloaded as for any device.
 */
export function GuestShared(props: {
  link: SharedLink;
  convex: ConvexReactClient;
  /** Leaves it for the app's front door. */
  onEnter: () => void;
}) {
  const { convex, link } = props;
  const load = useMemo(() => sharedLoader(convex), [convex]);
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
  const shown = cards && {
    catalog: cards.catalog,
    listVersion: cards.status.state === "ready" ? cards.status.version : null,
    source,
  };
  return (
    <SafeAreaView style={styles.app}>
      <ScrollView contentContainerStyle={styles.content}>
        {link.kind === "deck" ? (
          <GuestDeck load={load} id={link.id} shown={shown} footer={enter} />
        ) : (
          <GuestBinder load={load} id={link.id} shown={shown} footer={enter} />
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
