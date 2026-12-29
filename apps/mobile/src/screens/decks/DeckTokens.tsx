import type { DeckState, Vault } from "@mtg/core";
import { useState } from "react";
import { StyleSheet, Text, View } from "react-native";
import { colors, fonts } from "../../theme.ts";
import { useCardNames } from "../../use-card-names.ts";
import { useVault } from "../../vault-context.tsx";
import { CardSearch } from "../CardSearch.tsx";
import { Button, Muted, Row } from "../places/ui.tsx";
import { CardRow } from "./CardRow.tsx";

/*
 * The tokens of a deck (tracer F6, decision mtg-1fb): the tokens it makes,
 * each shown with its art. They are links, not cards in the deck: no number is
 * kept, the same token can be on any number of decks, and a token the user
 * owns stays where it is filed.
 */

type Attempt = (work: (v: Vault) => Promise<void>) => Promise<void>;

/** The deck's tokens, each with how many the user owns and a way to take it off. */
export function DeckTokens({ deck, attempt }: { deck: DeckState; attempt: Attempt }) {
  const { vault } = useVault();
  const nameOf = useCardNames(deck.tokens);
  if (deck.tokens.length === 0) return null;
  const copies = vault.copies();
  return (
    <View style={styles.tokens}>
      <Text role="heading" aria-level={3} style={styles.title}>
        {`Tokens (${deck.tokens.length})`}
      </Text>
      {deck.tokens.map((id) => {
        const name = nameOf(id);
        const owned = copies.filter((copy) => copy.printingId === id).length;
        return (
          <CardRow key={id} id={id} name={name} count={1}>
            {owned > 0 ? <Muted>{`You have ${owned}`}</Muted> : null}
            <Button
              label="Unlink"
              name={`Take ${name} off the tokens of ${deck.name}`}
              onPress={() => void attempt((v) => v.unlinkToken(deck.id, id))}
            />
          </CardRow>
        );
      })}
    </View>
  );
}

/** Links tokens to a deck: any token in the card list, owned or not. */
export function LinkToken({ deck, attempt }: { deck: DeckState; attempt: Attempt }) {
  const [open, setOpen] = useState(false);
  return (
    <>
      <Row>
        <Button
          label={open ? "Close tokens" : "Link a token"}
          name={open ? "Done linking tokens" : `Link a token to ${deck.name}`}
          expanded={open}
          onPress={() => setOpen(!open)}
        />
      </Row>
      {open ? (
        <>
          <Muted>
            A token here is a link: it stays where you keep it, and can be on other decks.
          </Muted>
          <CardSearch
            label={`Search tokens for ${deck.name}`}
            only="t:token"
            into={{
              name: `the tokens of ${deck.name}`,
              pick: ({ id }) => void attempt((v) => v.linkToken(deck.id, id)),
            }}
          />
        </>
      ) : null}
    </>
  );
}

const styles = StyleSheet.create({
  tokens: { gap: 6 },
  title: { fontFamily: fonts.bodySemibold, fontSize: 13, color: colors.text, marginTop: 6 },
});
