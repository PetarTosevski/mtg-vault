import { isVaultError } from "@mtg/core";
import type { ValueDay } from "@mtg/protocol";
import { useEffect, useState } from "react";
import { StyleSheet, Text, View } from "react-native";
import { formatMoney } from "../../money.ts";
import { colors, fonts } from "../../theme.ts";
import { MARKET_NAMES, usePriceSource } from "../../use-worth.ts";
import { useVault } from "../../vault-context.tsx";
import { Button, ErrorText, Muted } from "../places/ui.tsx";

type Read = { of: number; days: readonly ValueDay[] } | { of: number; failed: string } | null;

/** Days drawn as bars: the newest ones, so the chart fits a phone. */
const BARS = 60;
const CHART_HEIGHT = 96;

/**
 * What the collection was worth day by day (tracer V3, decision mtg-i1y.106),
 * by the chosen market: bars for the eye, and the same days as a list, newest
 * first. The server records a day once a day, so the history starts when that
 * began. Read when opened, so it needs a connection.
 */
export function ValueOverTime() {
  const [open, setOpen] = useState(false);
  return (
    <>
      <Button
        label="Value over time"
        name={open ? "Hide the value over time" : "Show the value over time"}
        expanded={open}
        selected={open}
        onPress={() => setOpen((shown) => !shown)}
      />
      {open ? <Days /> : null}
    </>
  );
}

function Days() {
  const { prices } = useVault();
  const source = usePriceSource();
  const [tries, setTries] = useState(0);
  const [read, setRead] = useState<Read>(null);

  useEffect(() => {
    let live = true;
    void prices.valueDays().then(
      (days) => {
        if (live) setRead({ of: tries, days });
      },
      (error: unknown) => {
        if (!isVaultError(error, "PRICE_HISTORY_NOT_REACHED")) throw error;
        if (live) setRead({ of: tries, failed: error.message });
      },
    );
    return () => {
      live = false;
    };
  }, [prices, tries]);

  if (read?.of !== tries) return <Muted>Reading the value…</Muted>;
  if ("failed" in read) {
    return (
      <>
        <ErrorText>{read.failed}</ErrorText>
        <Button
          label="Try again"
          name="Read the value over time again"
          onPress={() => setTries((n) => n + 1)}
        />
      </>
    );
  }
  if (read.days.length === 0) {
    return <Muted>No value recorded yet. It is recorded once a day.</Muted>;
  }
  const currency = source === "cardmarket" ? "EUR" : "USD";
  const days = read.days.map((day) => ({ day: day.day, ...day[source] }));
  const drawn = days.slice(-BARS);
  const most = Math.max(...drawn.map((day) => day.amount), 1);
  return (
    <>
      <Muted>{`By ${MARKET_NAMES[source]}, each day it was recorded`}</Muted>
      {/* The list below says the same in words. */}
      <View aria-hidden style={styles.chart}>
        {drawn.map((day) => (
          <View
            key={day.day}
            style={[styles.bar, { height: Math.max(2, (day.amount / most) * CHART_HEIGHT) }]}
          />
        ))}
      </View>
      <View role="list" accessibilityLabel="The collection's value over time" style={styles.days}>
        {[...days].reverse().map((day) => (
          <View key={day.day} role="listitem" style={styles.day}>
            <Text style={styles.date}>{day.day}</Text>
            <Text style={styles.amount}>{formatMoney({ amount: day.amount, currency })}</Text>
            {day.unpriced > 0 ? (
              <Text style={styles.date}>{`${day.unpriced} without a price`}</Text>
            ) : null}
          </View>
        ))}
      </View>
    </>
  );
}

const styles = StyleSheet.create({
  chart: { height: CHART_HEIGHT, flexDirection: "row", alignItems: "flex-end", gap: 2 },
  bar: { flex: 1, maxWidth: 24, borderRadius: 2, backgroundColor: colors.accent },
  days: { gap: 6 },
  day: { flexDirection: "row", gap: 10 },
  date: { fontFamily: fonts.bodyMedium, fontSize: 13, color: colors.muted },
  amount: { fontFamily: fonts.body, fontSize: 13, color: colors.text },
});
