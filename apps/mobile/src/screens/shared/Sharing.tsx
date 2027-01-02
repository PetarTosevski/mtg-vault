import { useState } from "react";
import { Share, StyleSheet, Text, View } from "react-native";
import { QrCode } from "../../qr-code.tsx";
import { colors, fonts } from "../../theme.ts";
import { Button, Muted, Row } from "../places/ui.tsx";

/**
 * Whether a deck or binder is public (decisions mtg-i1y.119, .122): private
 * until its owner says otherwise, in two steps, and private again in one. A
 * public one shows its link, to pass on.
 */
export function Sharing(props: {
  what: "deck" | "binder";
  name: string;
  isPublic: boolean;
  /** Its public link. */
  link: string;
  /** What anyone with the link sees, said before it is made public. */
  shows: string;
  onShare: (isPublic: boolean) => void;
}) {
  const { what, name, link, shows } = props;
  const [asking, setAsking] = useState(false);
  /** The link and its QR code: shown once it is made public, later only when asked for. */
  const [open, setOpen] = useState(false);
  const share = (isPublic: boolean) => {
    setAsking(false);
    setOpen(isPublic);
    props.onShare(isPublic);
  };

  if (props.isPublic)
    return (
      <View role="group" aria-label={`Sharing ${name}`} style={styles.sharing}>
        <Text style={styles.state}>Public</Text>
        {open ? (
          <>
            <Muted>{shows}</Muted>
            <QrCode text={link} name={`QR code of the link to ${name}`} />
            <Muted>
              {`Scanned, it opens the ${what}: in Black Lotus where it is installed, else in the browser.`}
            </Muted>
            <Text selectable accessibilityLabel={`Link to the public ${what}`} style={styles.link}>
              {link}
            </Text>
          </>
        ) : null}
        <Row>
          <Button
            label={open ? "Hide the QR code" : "Link and QR code"}
            name={`${open ? "Hide" : "Show"} the link and QR code of ${name}`}
            expanded={open}
            onPress={() => setOpen(!open)}
          />
          <Button
            label="Share the link"
            name={`Share the link to ${name}`}
            // Cancelled, or a browser without sharing: the link above can still be copied.
            onPress={() => void Share.share({ message: link }).catch(() => undefined)}
          />
          <Button label="Make private" name={`Make ${name} private`} onPress={() => share(false)} />
        </Row>
      </View>
    );
  return (
    <View role="group" aria-label={`Sharing ${name}`} style={styles.sharing}>
      {asking ? (
        <>
          <Muted>{shows}</Muted>
          <Row>
            <Button
              label="Make it public"
              kind="primary"
              name={`Make ${name} public`}
              onPress={() => share(true)}
            />
            <Button label="Cancel" onPress={() => setAsking(false)} />
          </Row>
        </>
      ) : (
        <Row>
          <Muted>{`Private: only you see this ${what}.`}</Muted>
          <Button
            label="Make public…"
            name={`Make ${name} public, after a look at what that shows`}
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
