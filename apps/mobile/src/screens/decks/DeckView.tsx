import { isVaultError } from "@mtg/core";
import type { CopyState, DeckState } from "@mtg/core";
import type { PrintingId } from "@mtg/protocol";
import { useState } from "react";
import type { ReactNode } from "react";
import { StyleSheet, Text, View } from "react-native";
import { CardImage } from "../../card-image.tsx";
import { stacksOf } from "../../stacks.ts";
import { colors, fonts } from "../../theme.ts";
import { useVault } from "../../vault-context.tsx";
import { describeLocation } from "../places/describe.ts";
import { Button, ErrorText, Field, Heading, Muted, Panel, Row } from "../places/ui.tsx";
import { FORMAT_NAMES, deckCounter } from "./formats.ts";

/** Rows shown for one search; typing more of the name narrows it down. */
const MAX_ROWS = 30;

/** One built deck (tracer 8): its counter, its cards, and a search that brings in cards you own. */
export function DeckView(props: {
  deck: DeckState;
  nameOf: (id: PrintingId) => string;
  onOpen: (copy: CopyState) => void;
  onClose: () => void;
}) {
  const { deck, nameOf } = props;
  const { vault } = useVault();
  const cards = vault.copiesAt({ kind: "deck", deckId: deck.id });
  const stacks = stacksOf(cards).sort((a, b) =>
    nameOf(a.first.printingId).localeCompare(nameOf(b.first.printingId)),
  );
  return (
    <Panel>
      <Heading>{deck.name}</Heading>
      <Muted>{`${FORMAT_NAMES[deck.format]} · ${deckCounter(deck.format, cards.length)}`}</Muted>
      {stacks.length === 0 ? <Muted>No cards in this deck yet.</Muted> : null}
      {stacks.map(({ key, first, count }) => (
        <CardRow key={key} id={first.printingId} name={nameOf(first.printingId)} count={count}>
          <Button
            label="Open"
            name={`Open ${nameOf(first.printingId)} in ${deck.name}`}
            onPress={() => props.onOpen(first)}
          />
        </CardRow>
      ))}
      <OwnedSearch deck={deck} nameOf={nameOf} />
      <Row>
        <Button label="Close" name={`Close deck ${deck.name}`} onPress={props.onClose} />
      </Row>
    </Panel>
  );
}

/** Finds cards you own outside this deck and where each one is; one tap moves it in (mtg-i1y.81). */
function OwnedSearch({ deck, nameOf }: { deck: DeckState; nameOf: (id: PrintingId) => string }) {
  const { vault, run } = useVault();
  const [query, setQuery] = useState("");
  const [error, setError] = useState<string | null>(null);
  const wanted = query.trim().toLowerCase();
  const found =
    wanted === ""
      ? []
      : stacksOf(
          vault
            .copies()
            .filter(
              (copy) =>
                !(copy.location.kind === "deck" && copy.location.deckId === deck.id) &&
                nameOf(copy.printingId).toLowerCase().includes(wanted),
            ),
        );

  async function bringIn(copy: CopyState) {
    setError(null);
    try {
      await run((v) => v.moveCopy(copy.id, { kind: "deck", deckId: deck.id }));
    } catch (e) {
      if (isVaultError(e)) setError(e.message);
      else throw e;
    }
  }

  return (
    <>
      <Field label="Search cards you own" value={query} onChange={setQuery} />
      <ErrorText>{error}</ErrorText>
      {wanted !== "" && found.length === 0 ? (
        <Muted>{`You own no other cards matching “${query.trim()}”.`}</Muted>
      ) : null}
      {found.slice(0, MAX_ROWS).map(({ key, first, count }) => {
        const name = nameOf(first.printingId);
        const place = describeLocation(vault, first.location);
        return (
          <CardRow key={key} id={first.printingId} name={name} count={count} detail={place}>
            <Button
              label="Add"
              kind="primary"
              name={`Add ${name} from ${place} to ${deck.name}`}
              onPress={() => void bringIn(first)}
            />
          </CardRow>
        );
      })}
      {found.length > MAX_ROWS ? (
        <Muted>{`${found.length - MAX_ROWS} more. Type more of the name.`}</Muted>
      ) : null}
    </>
  );
}

function CardRow(props: {
  id: PrintingId;
  name: string;
  count: number;
  detail?: string;
  children: ReactNode;
}) {
  return (
    <View style={styles.row}>
      <CardImage id={props.id} />
      <View style={styles.text}>
        <Text style={styles.name}>
          {props.count > 1 ? `${props.name} ×${props.count}` : props.name}
        </Text>
        {props.detail ? <Muted>{props.detail}</Muted> : null}
      </View>
      {props.children}
    </View>
  );
}

const styles = StyleSheet.create({
  row: { minHeight: 54, flexDirection: "row", alignItems: "center", gap: 10 },
  text: { flex: 1, gap: 2 },
  name: { fontFamily: fonts.bodyMedium, fontSize: 14, color: colors.text },
});
