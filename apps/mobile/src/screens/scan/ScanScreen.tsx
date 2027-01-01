import { isVaultError, matchScan, shownPrice } from "@mtg/core";
import type { CardPrinting, PrintingId } from "@mtg/protocol";
import { useCallback, useRef, useState } from "react";
import { StyleSheet, Text, View } from "react-native";
import { CardImage } from "../../card-image.tsx";
import { formatMoney } from "../../money.ts";
import { ScreenHeader } from "../../shell/ScreenHeader.tsx";
import { useSession } from "../../shell/session.tsx";
import { colors, fonts } from "../../theme.ts";
import { usePriceSource } from "../../use-worth.ts";
import { useVault } from "../../vault-context.tsx";
import { describeAttributes } from "../places/copy-details.tsx";
import { Button, ErrorText, Muted, Panel, Row } from "../places/ui.tsx";
import { ScanCamera } from "./ScanCamera";

/** Readings without a card (a second and a half) after which the card in view counts as taken away. */
const CLEARED = 5;

const edition = (p: CardPrinting) => `${p.set.toUpperCase()} · #${p.collectorNumber}`;

/**
 * Scan one card and add it (tracer P2, decision mtg-i1y.49): the camera reads
 * the card's name, set code and collector number, the card list on the phone
 * offers the printing, and nothing is added until the user says so. A
 * printing is offered once two readings in a row agree on it; "Other
 * printings" changes it, "Not this card" looks again. The card goes to
 * Unfiled with this session's finish, condition and language.
 */
export function ScanScreen() {
  const { catalog, run, catalogStatus } = useVault();
  const { newCopy } = useSession();
  const source = usePriceSource();
  const [offer, setOffer] = useState<CardPrinting | null>(null);
  const [others, setOthers] = useState<CardPrinting[] | null>(null);
  const [added, setAdded] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  /**
   * What the last reading found, whether a reading is being matched, the
   * printing turned down or just added, and how many readings in a row found
   * no card.
   */
  const seen = useRef({
    last: null as PrintingId | null,
    busy: false,
    refused: null as PrintingId | null,
    empty: 0,
  });

  const onLines = useCallback(
    (lines: string[]) => {
      const state = seen.current;
      if (state.busy) return;
      state.busy = true;
      void matchScan(catalog, lines)
        .then((found) => {
          const id = found?.id ?? null;
          if (found && id === state.last && id !== state.refused) {
            setOffer(found);
            setAdded(null);
            setError(null);
          }
          // Another card in view, or none for a while: the one turned down may be offered again.
          state.empty = id === null ? state.empty + 1 : 0;
          if (state.empty >= CLEARED || (id !== null && id !== state.refused)) state.refused = null;
          state.last = id;
        })
        .finally(() => {
          state.busy = false;
        });
    },
    [catalog],
  );

  function lookAgain(refused: PrintingId) {
    seen.current = { ...seen.current, last: null, refused, empty: 0 };
    setOffer(null);
    setOthers(null);
  }

  async function add(printing: CardPrinting) {
    setError(null);
    try {
      await run((v) =>
        v.addCopy({ printingId: printing.id, attributes: newCopy, to: { kind: "unfiled" } }),
      );
      setAdded(`${printing.name} (${edition(printing)}) is in Unfiled.`);
      lookAgain(printing.id);
    } catch (e) {
      if (isVaultError(e)) setError(e.message);
      else throw e;
    }
  }

  async function toggleOthers(card: CardPrinting) {
    setOthers(others ? null : await catalog.printingsOf(card.oracleId));
  }

  const price = offer ? shownPrice(offer, source) : undefined;
  return (
    <>
      <ScreenHeader title="Scan a card" back={{ href: "/add", name: "Back to adding cards" }} />
      {catalogStatus.state === "ready" ? null : (
        <Text role="status" style={styles.muted}>
          The card list has not downloaded yet. Scanning works once it is here.
        </Text>
      )}
      {added ? (
        <Text role="status" style={styles.status}>
          {added}
        </Text>
      ) : null}
      <ErrorText>{error}</ErrorText>
      {offer ? (
        <Panel>
          <View style={styles.offer}>
            <CardImage id={offer.id} width={110} />
            <View style={styles.offerText}>
              <Text role="heading" aria-level={2} style={styles.name}>
                {offer.name}
              </Text>
              <Muted>{edition(offer)}</Muted>
              {price ? <Text style={styles.price}>{formatMoney(price)}</Text> : null}
              <Muted>{`Added as: ${describeAttributes(newCopy)}`}</Muted>
            </View>
          </View>
          <Row>
            <Button
              label="Add"
              kind="primary"
              name={`Add ${offer.name} (${offer.set.toUpperCase()} ${offer.collectorNumber}) to Unfiled`}
              onPress={() => void add(offer)}
            />
            <Button
              label={others ? "Fewer" : "Other printings"}
              name={`${others ? "Hide" : "Other"} printings of ${offer.name}`}
              expanded={others !== null}
              onPress={() => void toggleOthers(offer)}
            />
            <Button label="Not this card" onPress={() => lookAgain(offer.id)} />
          </Row>
          {others ? (
            <View
              role="list"
              accessibilityLabel={`Printings of ${offer.name}`}
              style={styles.others}
            >
              {others.map((printing) => (
                <View key={printing.id} role="listitem" style={styles.other}>
                  <CardImage id={printing.id} />
                  <Text style={[styles.otherText, styles.muted]}>
                    {`${edition(printing)} · ${printing.releasedAt.slice(0, 4)}`}
                  </Text>
                  <Button
                    label={printing.id === offer.id ? "Chosen" : "Choose"}
                    name={`Choose ${printing.name} (${printing.set.toUpperCase()} ${printing.collectorNumber})`}
                    selected={printing.id === offer.id}
                    onPress={() => {
                      setOffer(printing);
                      setOthers(null);
                    }}
                  />
                </View>
              ))}
            </View>
          ) : null}
        </Panel>
      ) : (
        <Muted>Hold one card in the frame, its name at the top. Good light helps.</Muted>
      )}
      <ScanCamera active={offer === null} onLines={onLines} />
    </>
  );
}

const styles = StyleSheet.create({
  offer: { flexDirection: "row", gap: 12 },
  offerText: { flex: 1, gap: 4 },
  name: { fontFamily: fonts.display, fontSize: 20, color: colors.text },
  price: { fontFamily: fonts.bodyMedium, fontSize: 14, color: colors.text },
  muted: { fontFamily: fonts.body, fontSize: 13, color: colors.muted },
  status: { fontFamily: fonts.body, fontSize: 14, color: colors.text },
  others: { gap: 4 },
  other: { minHeight: 54, flexDirection: "row", flexWrap: "wrap", alignItems: "center", gap: 10 },
  otherText: { flexGrow: 1, flexShrink: 1, flexBasis: 60 },
});
