import type { CopyState, Vault } from "@mtg/core";
import type { PlaceScheme } from "@mtg/protocol";
import { useState } from "react";
import { Link, useLocalSearchParams, useRouter } from "expo-router";
import { StyleSheet } from "react-native";
import { ScreenHeader } from "../shell/ScreenHeader.tsx";
import { useSession } from "../shell/session.tsx";
import { colors, fonts } from "../theme.ts";
import { describeBought, describeWorth, useWorth } from "../use-worth.ts";
import { useVault } from "../vault-context.tsx";
import { DeckAbout } from "./decks/DeckAbout.tsx";
import { DeckSharing } from "./decks/DeckSharing.tsx";
import { DeckView } from "./decks/DeckView.tsx";
import { FORMAT_NAMES } from "./decks/formats.ts";
import { FIRST_LAYOUT } from "./decks/layouts.tsx";
import { NewDeck } from "./decks/NewDeck.tsx";
import { Tick } from "./decks/Tick.tsx";
import { DeckList, HolderList } from "./home/PlaceLists.tsx";
import { FillPlace } from "./places/fill.tsx";
import { NewPlace } from "./places/NewPlace.tsx";
import { ImportPanel } from "./import/ImportPanel.tsx";
import { BinderPages } from "./places/BinderPages.tsx";
import { BinderSharing } from "./places/BinderSharing.tsx";
import { BoxView } from "./places/PlaceView.tsx";
import { SchemeChoice, describeScheme } from "./places/SchemeChoice.tsx";
import { Button, Heading, Muted, Row } from "./places/ui.tsx";

const HOME = { href: "/", name: "Back to the vault" } as const;

export function BuildScreen() {
  return (
    <>
      <ScreenHeader title="Build">
        <Link href="/new/deck" style={styles.link}>
          New deck
        </Link>
      </ScreenHeader>
      <DeckList />
    </>
  );
}

export function BindersScreen() {
  return (
    <>
      <ScreenHeader title="Binders and bulk">
        <Link href="/new/place" style={styles.link}>
          New binder or box
        </Link>
      </ScreenHeader>
      <HolderList kind="binder" />
      <Heading>Bulk</Heading>
      <HolderList kind="box" />
    </>
  );
}

export function NewDeckScreen() {
  const router = useRouter();
  return (
    <>
      <ScreenHeader title="New deck" back={HOME} />
      <NewDeck
        onCreated={(id) => router.replace(`/deck/${id}`)}
        onCancel={() => router.replace("/")}
      />
      <ImportPanel preconsOnly onDeck={(id) => router.replace(`/deck/${id}`)} />
    </>
  );
}

export function NewPlaceScreen() {
  const router = useRouter();
  const { kind } = useLocalSearchParams<{ kind?: string }>();
  return (
    <>
      <ScreenHeader title="New binder or box" back={HOME} />
      <NewPlace
        first={kind === "box" ? "box" : "binder"}
        onCreated={(made) => router.replace(`/${made.kind}/${made.id}`)}
        onCancel={() => router.replace("/")}
      />
    </>
  );
}

/** The place an address names, among those in the vault; undefined for a deleted or mistyped one. */
function useNamed<T extends { readonly id: string }>(all: (vault: Vault) => readonly T[]) {
  const { vault } = useVault();
  const { id } = useLocalSearchParams<{ id: string }>();
  return all(vault).find((place) => place.id === id);
}

export function DeckScreen() {
  const router = useRouter();
  const deck = useNamed((vault) => vault.decks());
  const { nameOf, setOpened, layouts, setLayout } = useSession();
  const { vault } = useVault();
  if (!deck) return <NotHere what="deck" />;
  return (
    <>
      <ScreenHeader
        eyebrow={`${FORMAT_NAMES[deck.format]} · ${deck.deckKind === "list" ? "list" : "built"}`}
        title={deck.name}
        back={HOME}
      />
      <PlaceWorth copies={vault.copiesInDeck(deck.id)} />
      <Row>
        <Button
          label="Goldfish"
          name={`Goldfish ${deck.name}: play it alone`}
          onPress={() => router.push(`/deck/${deck.id}/goldfish`)}
        />
        <Button
          label="Spotlight"
          name={`Spotlight on ${deck.name}: the deck as a poster`}
          onPress={() => router.push(`/deck/${deck.id}/spotlight`)}
        />
      </Row>
      <DeckAbout key={`about:${deck.id}`} deck={deck} />
      <DeckSharing key={`sharing:${deck.id}`} deck={deck} />
      <DeckView
        key={deck.id}
        deck={deck}
        nameOf={nameOf}
        onOpen={setOpened}
        onDeleted={() => router.replace("/")}
        layout={layouts.get(deck.id) ?? FIRST_LAYOUT}
        onLayout={(layout) => setLayout(deck.id, layout)}
      />
    </>
  );
}

export function BinderScreen() {
  const binder = useNamed((vault) => vault.binders());
  const { vault, run } = useVault();
  const { nameOf, setOpened } = useSession();
  if (!binder) return <NotHere what="binder" />;
  const cards = vault
    .copies()
    .filter(({ location }) => location.kind === "binder" && location.binderId === binder.id).length;
  // The pages with cards, and one empty page after them.
  const lastPage = vault.lastUsedPage(binder.id) + 1;
  return (
    <>
      <ScreenHeader
        title={binder.name}
        detail={`9-pocket · ${cards} ${cards === 1 ? "card" : "cards"}`}
        back={HOME}
      />
      <Row>
        <Tick
          on={binder.forTrade}
          name="Trade binder"
          label="Trade binder: every card in it is for trade"
          onPress={() => void run((v) => v.markBinder(binder.id, !binder.forTrade))}
        />
      </Row>
      <PlaceWorth
        copies={vault
          .copies()
          .filter((c) => c.location.kind === "binder" && c.location.binderId === binder.id)}
      />
      <SchemeRow
        key={`scheme ${binder.id}`}
        place={binder}
        onChange={(scheme) => void run((v) => v.setBinderScheme(binder.id, scheme))}
      />
      <FillPlace key={`fill ${binder.id}`} kind="binder" place={binder} />
      <BinderSharing key={`sharing ${binder.id}`} binder={binder} />
      <BinderPages
        key={binder.id}
        vault={vault}
        binderId={binder.id}
        lastPage={lastPage}
        nameOf={nameOf}
        onOpen={setOpened}
      />
    </>
  );
}

export function BoxScreen() {
  const box = useNamed((vault) => vault.boxes());
  const { vault, run } = useVault();
  const { nameOf, setOpened } = useSession();
  if (!box) return <NotHere what="box" />;
  return (
    <>
      <ScreenHeader title={box.name} back={HOME} />
      <PlaceWorth
        copies={vault
          .copies()
          .filter((c) => c.location.kind === "box" && c.location.boxId === box.id)}
      />
      <SchemeRow
        key={`scheme ${box.id}`}
        place={box}
        onChange={(scheme) => void run((v) => v.setBoxScheme(box.id, scheme))}
      />
      <FillPlace key={`fill ${box.id}`} kind="box" place={box} />
      <BoxView vault={vault} box={box} nameOf={nameOf} onOpen={setOpened} />
    </>
  );
}

/** What the cards of a deck, binder or box are worth together (tracer V1); nothing for an empty one. */
function PlaceWorth({ copies }: { copies: readonly CopyState[] }) {
  const worth = useWorth(copies);
  if (!worth || copies.length === 0) return null;
  const bought = describeBought(worth);
  return (
    <>
      <Muted>{describeWorth(worth)}</Muted>
      {bought ? <Muted>{bought}</Muted> : null}
    </>
  );
}

/** What a binder or a box is for, and changing it (tracers F1, F2). */
function SchemeRow(props: {
  place: { name: string; scheme: PlaceScheme | null };
  onChange: (scheme: PlaceScheme | null) => void;
}) {
  const { place, onChange } = props;
  const [changing, setChanging] = useState(false);
  return (
    <>
      <Row>
        {changing ? null : <Muted>{describeScheme(place.scheme)}</Muted>}
        <Button
          label={changing ? "Done" : "Change scheme"}
          name={
            changing
              ? `Done with the scheme of ${place.name}`
              : `Change the scheme of ${place.name}`
          }
          expanded={changing}
          onPress={() => setChanging((open) => !open)}
        />
      </Row>
      {changing ? <SchemeChoice value={place.scheme} onChange={onChange} /> : null}
    </>
  );
}

const NotHere = ({ what }: { what: string }) => (
  <>
    <ScreenHeader title="Not here" back={HOME} />
    <Muted>{`That ${what} isn't in your vault. It may have been deleted.`}</Muted>
  </>
);

const styles = StyleSheet.create({
  link: {
    paddingVertical: 12,
    paddingHorizontal: 8,
    fontFamily: fonts.bodySemibold,
    fontSize: 14,
    color: colors.accent,
  },
});
