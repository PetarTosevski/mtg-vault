import type { DeckState } from "@mtg/core";
import { useState } from "react";
import { Share, StyleSheet, Text, View } from "react-native";
import { QrCode } from "../../qr-code.tsx";
import { publicDeckLink } from "../../site.ts";
import { colors, fonts } from "../../theme.ts";
import { useVault } from "../../vault-context.tsx";
import { Button, Muted, Row } from "../places/ui.tsx";

const WHAT_SHOWS =
  "Anyone with the link sees its name, description, roles and cards. Never your other cards, what you paid, or who you are.";

/**
 * Whether a deck is public (decision mtg-i1y.119): private until its owner
 * says otherwise, in two steps, and private again in one. A public deck shows
 * its link, to pass on.
 */
export function DeckSharing({ deck }: { deck: DeckState }) {
  const { run } = useVault();
  const [asking, setAsking] = useState(false);
  const link = publicDeckLink(deck.id);
  const share = (isPublic: boolean) => {
    setAsking(false);
    void run((vault) => vault.shareDeck(deck.id, isPublic));
  };

  if (deck.public)
    return (
      <View role="group" aria-label={`Sharing ${deck.name}`} style={styles.sharing}>
        <Text style={styles.state}>Public</Text>
        <Muted>{WHAT_SHOWS}</Muted>
        <QrCode text={link} name={`QR code of the link to ${deck.name}`} />
        <Muted>
          Scanned, it opens the deck: in Black Lotus where it is installed, else in the browser.
        </Muted>
        <Text selectable accessibilityLabel="Link to the public deck" style={styles.link}>
          {link}
        </Text>
        <Row>
          <Button
            label="Share the link"
            name={`Share the link to ${deck.name}`}
            // Cancelled, or a browser without sharing: the link above can still be copied.
            onPress={() => void Share.share({ message: link }).catch(() => undefined)}
          />
          <Button
            label="Make private"
            name={`Make ${deck.name} private`}
            onPress={() => share(false)}
          />
        </Row>
      </View>
    );
  return (
    <View role="group" aria-label={`Sharing ${deck.name}`} style={styles.sharing}>
      {asking ? (
        <>
          <Muted>{WHAT_SHOWS}</Muted>
          <Row>
            <Button
              label="Make it public"
              kind="primary"
              name={`Make ${deck.name} public`}
              onPress={() => share(true)}
            />
            <Button label="Cancel" onPress={() => setAsking(false)} />
          </Row>
        </>
      ) : (
        <Row>
          <Muted>Private: only you see this deck.</Muted>
          <Button
            label="Make public…"
            name={`Make ${deck.name} public, after a look at what that shows`}
            expanded={false}
            onPress={() => setAsking(true)}
          />
        </Row>
      )}
    </View>
  );
}

const styles = StyleSheet.create({
  sharing: { gap: 8 },
  state: { fontFamily: fonts.bodySemibold, fontSize: 13, color: colors.accent },
  link: { fontFamily: fonts.bodyMedium, fontSize: 13, color: colors.text },
});
