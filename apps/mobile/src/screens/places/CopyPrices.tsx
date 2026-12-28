import { isVaultError, pricePoints, priceSourceFor } from "@mtg/core";
import type { CopyState, PricePoint } from "@mtg/core";
import type { PriceMarket } from "@mtg/protocol";
import { useEffect, useState } from "react";
import { StyleSheet, Text, View } from "react-native";
import { formatMoney } from "../../money.ts";
import { deviceRegion } from "../../region";
import { colors, fonts } from "../../theme.ts";
import { useVault } from "../../vault-context.tsx";
import { finishName } from "./copy-details.tsx";
import { Button, ErrorText, Muted } from "./ui.tsx";

const MARKETS: Readonly<Record<PriceMarket, string>> = {
  cardmarket: "Cardmarket",
  tcgplayer: "TCGplayer",
};

type Read = { of: string; points: readonly PricePoint[] } | { of: string; failed: string } | null;

/**
 * What a card's printing has cost over time (tracer PH1, decision
 * mtg-i1y.101): the price in the copy's own finish, from the source the
 * device's region picks, newest first, each with the day it became that.
 * Read from the server when opened, so it needs a connection.
 */
export function CopyPrices({ copy, name }: { copy: CopyState; name: string }) {
  const { prices } = useVault();
  const [source] = useState(() => priceSourceFor(deviceRegion()));
  const [tries, setTries] = useState(0);
  const [read, setRead] = useState<Read>(null);
  const { finish } = copy.attributes;
  /** What is being asked for: another printing or finish, or another try, reads again. */
  const asked = `${copy.printingId} ${finish} ${tries}`;

  useEffect(() => {
    let live = true;
    void prices.daysOf(copy.printingId).then(
      (days) => {
        if (live) setRead({ of: asked, points: pricePoints(days, source, finish).reverse() });
      },
      (error: unknown) => {
        if (!isVaultError(error, "PRICE_HISTORY_NOT_REACHED")) throw error;
        if (live) setRead({ of: asked, failed: error.message });
      },
    );
    return () => {
      live = false;
    };
  }, [prices, copy.printingId, finish, source, asked]);

  if (read?.of !== asked) return <Muted>Reading the prices…</Muted>;
  if ("failed" in read) {
    return (
      <>
        <ErrorText>{read.failed}</ErrorText>
        <Button
          label="Try again"
          name={`Read the prices of ${name} again`}
          onPress={() => setTries((n) => n + 1)}
        />
      </>
    );
  }
  const kind = `${MARKETS[source]}, ${finishName(finish).toLowerCase()}`;
  if (read.points.length === 0) {
    return (
      <Muted>{`No ${kind} prices recorded for this card yet. Prices are recorded once a day.`}</Muted>
    );
  }
  return (
    <>
      <Muted>{`${kind}: the price on the day it changed`}</Muted>
      <View role="list" accessibilityLabel={`Prices of ${name}`} style={styles.days}>
        {read.points.map((point) => (
          <View key={point.day} role="listitem" style={styles.day}>
            <Text style={styles.date}>{point.day}</Text>
            <Text style={styles.price}>{formatMoney(point)}</Text>
          </View>
        ))}
      </View>
    </>
  );
}

const styles = StyleSheet.create({
  days: { gap: 6 },
  day: { flexDirection: "row", gap: 10 },
  date: { fontFamily: fonts.bodyMedium, fontSize: 13, color: colors.muted },
  price: { flex: 1, fontFamily: fonts.body, fontSize: 13, color: colors.text },
});
