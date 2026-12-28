import type { CopyState, CopyStep, Vault } from "@mtg/core";
import { useEffect, useState } from "react";
import { StyleSheet, Text, View } from "react-native";
import { localDate } from "../../local-date.ts";
import { formatMoney } from "../../money.ts";
import { colors, fonts } from "../../theme.ts";
import { useVault } from "../../vault-context.tsx";
import { describeLocation } from "./describe.ts";
import { Muted } from "./ui.tsx";

/** Why a card left, as the history says it. */
function leaving(why: Extract<CopyStep, { kind: "left" }>["why"]): string {
  switch (why.kind) {
    case "mistake":
      return "Taken out: added by mistake";
    case "sold": {
      const price = why.price ? ` for ${formatMoney(why.price)}` : "";
      return `Sold${price}${why.buyer ? ` to ${why.buyer}` : ""}`;
    }
    case "lost-or-damaged":
      return "Lost or damaged";
    case "traded":
      return "Traded away";
    case "trade-undone":
      return "Given back: the trade was undone";
  }
}

/** One step in words: "Moved from Unfiled to Rares, page 1, row 1, column 1" (rule C6). */
function describeStep(vault: Vault, step: CopyStep): string {
  const place = (at: Parameters<typeof describeLocation>[1]) => describeLocation(vault, at);
  switch (step.kind) {
    case "came":
      return `${step.how === "trade" ? "Received in a trade" : "Added"}, to ${place(step.to)}`;
    case "moved":
      return `Moved from ${place(step.from)} to ${place(step.to)}`;
    case "left":
      return `${leaving(step.why)}, from ${place(step.from)}`;
    case "back":
      return `Back in the collection, in ${place(step.to)}`;
  }
}

/**
 * A card's own history (tracer H1, decision mtg-i1y.100): when it came in and
 * every place it has been since, oldest first, each with its day on this
 * device's calendar.
 */
export function CopyHistory({ copy, name }: { copy: CopyState; name: string }) {
  const { vault } = useVault();
  const [found, setFound] = useState<{ of: CopyState; steps: readonly CopyStep[] } | null>(null);

  useEffect(() => {
    let live = true;
    void vault.historyOf(copy.id).then((steps) => {
      if (live) setFound({ of: copy, steps });
    });
    return () => {
      live = false;
    };
    // The copy is a new object whenever something happened to it.
  }, [vault, copy]);

  if (found?.of !== copy) return <Muted>Reading the history…</Muted>;
  return (
    <View role="list" accessibilityLabel={`History of ${name}`} style={styles.steps}>
      {found.steps.map((step) => (
        <View key={step.id} role="listitem" style={styles.step}>
          <Text style={styles.day}>{localDate(new Date(step.at))}</Text>
          <Text style={styles.what}>{describeStep(vault, step)}</Text>
        </View>
      ))}
    </View>
  );
}

const styles = StyleSheet.create({
  steps: { gap: 6 },
  step: { flexDirection: "row", gap: 10 },
  day: { fontFamily: fonts.bodyMedium, fontSize: 13, color: colors.muted },
  what: { flex: 1, fontFamily: fonts.body, fontSize: 13, color: colors.text },
});
