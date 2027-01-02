import { isVaultError, matchScan, shownPrice } from "@mtg/core";
import type { Scan, ScannedCard } from "@mtg/core";
import type { CardPrinting, CopyAttributes, OracleId, PrintingId } from "@mtg/protocol";
import { useCallback, useEffect, useRef, useState } from "react";
import { StyleSheet, Text, Vibration, View } from "react-native";
import { CardImage } from "../../card-image.tsx";
import { formatMoney } from "../../money.ts";
import { ScreenHeader } from "../../shell/ScreenHeader.tsx";
import { useSession } from "../../shell/session.tsx";
import { colors, fonts } from "../../theme.ts";
import { usePriceSource } from "../../use-worth.ts";
import { useVault } from "../../vault-context.tsx";
import { DestinationPicker } from "../places/DestinationPicker.tsx";
import { NewCardDefaults } from "../places/NewCardDefaults.tsx";
import { describeAttributes } from "../places/copy-details.tsx";
import { describeLocation, destinationName } from "../places/describe.ts";
import { Button, ErrorText, Heading, Muted, Panel, Row } from "../places/ui.tsx";
import { ScanCamera } from "./ScanCamera";
import { routeScan } from "./route-scan.ts";
import type { Route, Wanted } from "./route-scan.ts";

/** Readings without a card (a second and a half) after which the card in view counts as taken away. */
const CLEARED = 5;
/** Readings in a row that have to agree: one more where nobody confirms the card. */
const AGREEING = { single: 2, batch: 3 } as const;
/** The most scanned cards listed: the newest. */
const LISTED = 20;

const edition = (p: CardPrinting) => `${p.set.toUpperCase()} · #${p.collectorNumber}`;

/** A card added here, as the list under the camera shows it. */
interface Scanned {
  readonly scan: Scan;
  readonly printing: CardPrinting;
  readonly attributes: CopyAttributes;
}

/** A card several decks wished for, waiting for the user to say which gets it. */
interface Asked {
  readonly printing: CardPrinting;
  readonly attributes: CopyAttributes;
  readonly wanted: readonly Wanted[];
}

/**
 * Scanning cards (tracers P2, P3 and P4; decisions mtg-i1y.49, .59 point 8).
 * The camera reads each card's name, set code and collector number, and the
 * card list on the phone names the printing. One after another: a card is
 * added as soon as three readings agree, with a short buzz, and can be undone.
 * One at a time: nothing is added until the user says so. A card left lying
 * there counts once, whichever printing it is read as; "One more" adds
 * another like it. Cards go where `routeScan` says, with this session's
 * finish, condition and language.
 */
export function ScanScreen() {
  const { vault, catalog, run, catalogStatus } = useVault();
  const { newCopy, scanMode, setScanMode, scanByRules, setScanByRules, opened, setOpened } =
    useSession();
  const source = usePriceSource();
  const [offer, setOffer] = useState<CardPrinting | null>(null);
  const [asked, setAsked] = useState<Asked | null>(null);
  const [scanned, setScanned] = useState<readonly Scanned[]>([]);
  const [said, setSaid] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [settings, setSettings] = useState(false);
  /**
   * What the last readings found and how many in a row agree on it, whether
   * one is being worked on, the card turned down or just added, and how many
   * readings in a row found no card.
   */
  const seen = useRef({
    last: null as PrintingId | null,
    agreeing: 0,
    busy: false,
    refused: null as OracleId | null,
    empty: 0,
  });

  /** Runs a change, showing why if it is refused; whether it went through. */
  const attempt = useCallback(async (work: () => Promise<void>): Promise<boolean> => {
    setError(null);
    try {
      await work();
      return true;
    } catch (e) {
      if (!isVaultError(e)) throw e;
      setError(e.message);
      return false;
    }
  }, []);

  const put = useCallback(
    async (
      printing: CardPrinting,
      attributes: CopyAttributes,
      where: Pick<ScannedCard, "to" | "fills">,
    ) => {
      const { scan, at } = await run(async (v) => {
        const done = await v.addScanned({ printingId: printing.id, attributes, ...where });
        return { scan: done, at: v.whereIs(done.copyId) };
      });
      setScanned((all) => [{ scan, printing, attributes }, ...all]);
      setSaid(`${printing.name} (${edition(printing)}) is in ${describeLocation(vault, at)}.`);
    },
    [run, vault],
  );

  /** Adds a card where it belongs, or asks which deck gets it. */
  const add = useCallback(
    (printing: CardPrinting, attributes: CopyAttributes) =>
      attempt(async () => {
        const how = { byRules: scanByRules, source };
        const route = await routeScan({ vault, catalog }, printing, attributes, how);
        if ("ask" in route) setAsked({ printing, attributes, wanted: route.ask });
        else await put(printing, attributes, route);
      }),
    [attempt, put, vault, catalog, scanByRules, source],
  );

  const onLines = useCallback(
    (lines: string[]) => {
      const state = seen.current;
      if (state.busy) return;
      state.busy = true;
      void matchScan(catalog, lines)
        .then(async (found) => {
          state.empty = found ? 0 : state.empty + 1;
          // No card for a while: the one turned down or added was taken away, and may come back.
          if (state.empty >= CLEARED) state.refused = null;
          state.agreeing = found && found.id === state.last ? state.agreeing + 1 : 1;
          state.last = found?.id ?? null;
          if (!found || found.oracleId === state.refused) return;
          if (state.agreeing < AGREEING[scanMode]) return;
          // From here this card counts as seen, until another is or it was taken away.
          state.refused = found.oracleId;
          state.agreeing = 0;
          if (scanMode === "single") {
            setError(null);
            setSaid(null);
            setOffer(found);
            return;
          }
          // Felt without looking up from the cards.
          Vibration.vibrate(60);
          await add(found, newCopy);
        })
        .finally(() => {
          state.busy = false;
        });
    },
    [catalog, scanMode, add, newCopy],
  );

  async function undo({ scan, printing }: Scanned) {
    await attempt(async () => {
      await run((v) => v.undoScan(scan));
      setScanned((all) => all.filter((one) => one.scan.copyId !== scan.copyId));
      setSaid(`${printing.name} was taken back.`);
    });
  }

  async function give({ printing, attributes }: Asked, fills: Wanted | null) {
    const to = { kind: "unfiled" } as const;
    const done = await attempt(() => put(printing, attributes, fills ? { to, fills } : { to }));
    if (done) setAsked(null);
  }

  // A card that left the collection since, by its panel or another device, has nothing left to undo.
  const here = scanned.filter(({ scan }) => vault.copy(scan.copyId)?.gone === null);
  const listed = here.slice(0, LISTED);
  const deckName = ({ deckId }: Wanted) => vault.deck(deckId)?.name ?? "a deck";
  return (
    <>
      <ScreenHeader title="Scan cards" back={{ href: "/add", name: "Back to adding cards" }} />
      {catalogStatus.state === "ready" ? null : (
        <Text role="status" style={styles.muted}>
          The card list has not downloaded yet. Scanning works once it is here.
        </Text>
      )}
      <Row>
        <Button
          label="One after another"
          name="Scan one after another: each card is added by itself"
          selected={scanMode === "batch"}
          onPress={() => {
            setOffer(null);
            setScanMode("batch");
          }}
        />
        <Button
          label="One at a time"
          name="Scan one at a time: each card waits for you"
          selected={scanMode === "single"}
          onPress={() => setScanMode("single")}
        />
      </Row>
      <Row>
        <Muted>{`${describeAttributes(newCopy)} · ${scanByRules ? "by your filing rules, else to" : "to"} ${destinationName(vault, vault.destinationFor("scan"))}`}</Muted>
        <Button
          label={settings ? "Done" : "Settings"}
          name={
            settings
              ? "Close the scan settings"
              : "Scan settings: what cards are added as, and where"
          }
          expanded={settings}
          onPress={() => setSettings(!settings)}
        />
      </Row>
      {settings ? (
        <>
          <NewCardDefaults />
          <Row>
            <Button
              label={scanByRules ? "✓ Follow my filing rules" : "Follow my filing rules"}
              name="Put scanned cards where my filing rules say"
              selected={scanByRules}
              onPress={() => setScanByRules(!scanByRules)}
            />
          </Row>
          <DestinationPicker intake="scan" />
          <Muted>
            {scanByRules
              ? "Wishlisted cards go to their deck, others to the binder or box made for them, and the rest to the place above."
              : "Wishlisted cards go to their deck, and the rest to the place above."}
          </Muted>
        </>
      ) : null}
      {said ? (
        <Text role="status" style={styles.status}>
          {said}
        </Text>
      ) : null}
      <ErrorText>{error}</ErrorText>
      {asked ? (
        <Panel>
          <Heading>{`Which deck gets ${asked.printing.name}?`}</Heading>
          <Muted>{`${asked.wanted.length} decks have it on the wishlist.`}</Muted>
          <Row>
            {asked.wanted.map((one) => (
              <Button
                key={one.deckId}
                label={deckName(one)}
                kind="primary"
                name={`Put ${asked.printing.name} in ${deckName(one)}`}
                onPress={() => void give(asked, one)}
              />
            ))}
            <Button
              label="Set aside, to Unfiled"
              name={`Set ${asked.printing.name} aside, to Unfiled`}
              onPress={() => void give(asked, null)}
            />
            <Button
              label="Don't add it"
              name={`Don't add ${asked.printing.name}`}
              onPress={() => setAsked(null)}
            />
          </Row>
        </Panel>
      ) : offer ? (
        <Offer
          printing={offer}
          onPrinting={setOffer}
          onAdd={() =>
            void add(offer, newCopy).then((done) => {
              if (done) setOffer(null);
            })
          }
          onRefuse={() => setOffer(null)}
        />
      ) : (
        <Muted>Hold one card in the frame, its name at the top. Good light helps.</Muted>
      )}
      <ScanCamera active={!offer && !asked && !opened} onLines={onLines} />
      {listed.length > 0 ? (
        <>
          <Heading>{`Scanned now · ${here.length}`}</Heading>
          {here.length > LISTED ? <Muted>{`The last ${LISTED} are shown.`}</Muted> : null}
          <View role="list" accessibilityLabel="Cards scanned now" style={styles.others}>
            {listed.map((one) => {
              const copy = vault.copy(one.scan.copyId);
              if (!copy) return null;
              const { name } = one.printing;
              return (
                <View key={copy.id} role="listitem" style={styles.other}>
                  <CardImage id={copy.printingId} />
                  <View style={styles.otherText}>
                    <Text style={styles.status}>{name}</Text>
                    <Muted>{describeLocation(vault, copy.location)}</Muted>
                  </View>
                  <Button
                    label="Undo"
                    name={`Undo scanning ${name}`}
                    onPress={() => void undo(one)}
                  />
                  <Button
                    label="One more"
                    name={`Add one more ${name}`}
                    onPress={() => void add(one.printing, copy.attributes)}
                  />
                  <Button label="Open" name={`Open ${name}`} onPress={() => setOpened(copy)} />
                </View>
              );
            })}
          </View>
        </>
      ) : null}
    </>
  );
}

/** The card in view, one at a time: what it is, where it would go, and the printing if it was misread. */
function Offer(props: {
  printing: CardPrinting;
  onPrinting: (printing: CardPrinting) => void;
  onAdd: () => void;
  onRefuse: () => void;
}) {
  const { printing } = props;
  const { vault, catalog, version } = useVault();
  const { newCopy, scanByRules } = useSession();
  const source = usePriceSource();
  const [others, setOthers] = useState<CardPrinting[] | null>(null);
  const [route, setRoute] = useState<Route | null>(null);
  // `version`: where it goes changes with the collection, as when another place is chosen.
  useEffect(() => {
    let live = true;
    const how = { byRules: scanByRules, source };
    void routeScan({ vault, catalog }, printing, newCopy, how).then((found) => {
      if (live) setRoute(found);
    });
    return () => {
      live = false;
    };
  }, [vault, catalog, version, printing, newCopy, scanByRules, source]);

  const price = shownPrice(printing, source);
  const fills = route && "to" in route ? route.fills : undefined;
  const place = !route
    ? null
    : "ask" in route
      ? "a deck you pick"
      : fills?.deckId
        ? (vault.deck(fills.deckId)?.name ?? "its deck")
        : destinationName(vault, route.to);
  const exact = `${printing.name} (${printing.set.toUpperCase()} ${printing.collectorNumber})`;
  return (
    <Panel>
      <View style={styles.offer}>
        <CardImage id={printing.id} width={110} />
        <View style={styles.offerText}>
          <Text role="heading" aria-level={2} style={styles.name}>
            {printing.name}
          </Text>
          <Muted>{edition(printing)}</Muted>
          {price ? <Text style={styles.price}>{formatMoney(price)}</Text> : null}
          <Muted>{`Added as: ${describeAttributes(newCopy)}`}</Muted>
          {place ? <Muted>{`Goes to ${place}${fills ? ", from your wishlist" : ""}`}</Muted> : null}
        </View>
      </View>
      <Row>
        <Button
          label="Add"
          kind="primary"
          name={`Add ${exact} to ${place ?? "…"}`}
          disabled={!place}
          onPress={props.onAdd}
        />
        <Button
          label={others ? "Fewer" : "Other printings"}
          name={`${others ? "Hide" : "Other"} printings of ${printing.name}`}
          expanded={others !== null}
          onPress={() =>
            others ? setOthers(null) : void catalog.printingsOf(printing.oracleId).then(setOthers)
          }
        />
        <Button label="Not this card" onPress={props.onRefuse} />
      </Row>
      {others ? (
        <View
          role="list"
          accessibilityLabel={`Printings of ${printing.name}`}
          style={styles.others}
        >
          {others.map((other) => (
            <View key={other.id} role="listitem" style={styles.other}>
              <CardImage id={other.id} />
              <Text style={[styles.otherText, styles.muted]}>
                {`${edition(other)} · ${other.releasedAt.slice(0, 4)}`}
              </Text>
              <Button
                label={other.id === printing.id ? "Chosen" : "Choose"}
                name={`Choose ${other.name} (${other.set.toUpperCase()} ${other.collectorNumber})`}
                selected={other.id === printing.id}
                onPress={() => {
                  props.onPrinting(other);
                  setOthers(null);
                }}
              />
            </View>
          ))}
        </View>
      ) : null}
    </Panel>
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
