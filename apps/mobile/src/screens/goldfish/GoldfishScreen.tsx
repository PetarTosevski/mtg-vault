import type { DeckState } from "@mtg/core";
import { useLocalSearchParams } from "expo-router";
import { useState } from "react";
import { ScreenHeader } from "../../shell/ScreenHeader.tsx";
import { useVault } from "../../vault-context.tsx";
import { Button, Muted, Panel, Row } from "../places/ui.tsx";
import { GoldfishTable } from "./GoldfishTable.tsx";
import { Odds } from "./Odds.tsx";
import { useDeckCards, useGoldfish } from "./use-goldfish.ts";

/** Goldfish (decision mtg-i1y.117): a deck played alone, and the odds of its opening hands. */
export function GoldfishScreen() {
  const { vault } = useVault();
  const { id } = useLocalSearchParams<{ id: string }>();
  const deck = vault.decks().find((known) => known.id === id);
  return (
    <>
      <ScreenHeader
        eyebrow="Goldfish"
        title={deck?.name ?? "No such deck"}
        back={{ href: deck ? `/deck/${deck.id}` : "/", name: "Back to the deck" }}
      />
      {deck ? <Play deck={deck} /> : <Muted>This deck is not in the vault.</Muted>}
    </>
  );
}

function Play({ deck }: { deck: DeckState }) {
  const cards = useDeckCards(deck);
  const goldfish = useGoldfish(deck, cards);
  const [odds, setOdds] = useState(false);
  if (cards?.length === 0)
    return <Muted>This deck has no cards yet. Add some, then play it here.</Muted>;
  if (!cards || !goldfish) return <Muted>Shuffling…</Muted>;
  return (
    <Panel>
      <GoldfishTable deck={deck} goldfish={goldfish} />
      <Row>
        <Button
          label={odds ? "Hide the odds" : "Opening hand odds"}
          expanded={odds}
          onPress={() => setOdds(!odds)}
        />
      </Row>
      {odds ? <Odds cards={cards} /> : null}
    </Panel>
  );
}
