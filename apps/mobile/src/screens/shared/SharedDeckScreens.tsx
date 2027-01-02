import { publicDeck } from "@mtg/core";
import { useLocalSearchParams } from "expo-router";
import { useMemo } from "react";
import { ScreenHeader } from "../../shell/ScreenHeader.tsx";
import { usePriceSource } from "../../use-worth.ts";
import { useVault } from "../../vault-context.tsx";
import { FORMAT_NAMES } from "../decks/formats.ts";
import { ErrorText, Muted } from "../places/ui.tsx";
import { SharedDeck } from "./SharedDeck.tsx";
import { NO_DECK, useLoadedDeck } from "./use-loaded-deck.ts";

const HOME = { href: "/", name: "Back to the collection" } as const;

/** Someone's public deck, opened by its link while signed in (decision mtg-i1y.119). */
export function SharedDeckScreen() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const { catalog, catalogStatus, loadShared } = useVault();
  const source = usePriceSource();
  const deck = useLoadedDeck(loadShared, id);
  if (typeof deck === "string")
    return (
      <>
        <ScreenHeader title="Public deck" back={HOME} />
        {deck === "loading" ? (
          <Muted>{NO_DECK.loading}</Muted>
        ) : (
          <ErrorText>{NO_DECK[deck]}</ErrorText>
        )}
      </>
    );
  return (
    <>
      <ScreenHeader
        eyebrow={`Public deck · ${FORMAT_NAMES[deck.format]}`}
        title={deck.name}
        back={HOME}
      />
      <SharedDeck
        deck={deck}
        catalog={catalog}
        listVersion={catalogStatus.state === "ready" ? catalogStatus.version : null}
        source={source}
      />
    </>
  );
}

/** The user's own deck as its public page would show it, public or not. */
export function SpotlightScreen() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const { vault, catalog, catalogStatus, version } = useVault();
  const source = usePriceSource();
  // Worked out again only when the collection changed (`version`), so the cards are not looked up on every render.
  const shown = useMemo(() => {
    const deck = vault.decks().find((one) => one.id === id && !one.deleted);
    return deck && version >= 0 ? publicDeck(deck, vault.copies()) : null;
  }, [id, vault, version]);
  const back = { href: `/deck/${id}`, name: "Back to the deck" } as const;
  if (!shown) return <ScreenHeader title="No such deck" back={HOME} />;
  return (
    <>
      <ScreenHeader eyebrow="Spotlight" title={shown.name} back={back} />
      <SharedDeck
        deck={shown}
        catalog={catalog}
        listVersion={catalogStatus.state === "ready" ? catalogStatus.version : null}
        source={source}
      />
    </>
  );
}
