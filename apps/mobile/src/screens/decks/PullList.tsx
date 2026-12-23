import { byPlace } from "@mtg/core";
import type { CopyState, DeckState, Pull, PullLine } from "@mtg/core";
import type { CardPrinting, CopyId, PrintingId } from "@mtg/protocol";
import { Pressable, StyleSheet, Text, View } from "react-native";
import { stacksOf } from "../../stacks.ts";
import { colors, fonts } from "../../theme.ts";
import { Button, Heading, Muted, Row } from "../places/ui.tsx";
import { CardRow } from "./CardRow.tsx";
import { CopyMenu, describeCopy, useWhere } from "./CopyMenu.tsx";

/**
 * The copies to fetch for a list deck, place by place, to walk along the
 * shelf with (tracer 8d, decision mtg-i1y.83): tick each card once it is in
 * hand; only the ticked ones move into the deck.
 */
export function PullList(props: {
  deck: DeckState;
  pulls: readonly PullLine[];
  ticked: ReadonlySet<CopyId>;
  onTick: (ticked: ReadonlySet<CopyId>) => void;
  nameOf: (id: PrintingId) => string;
  printingOf: (copy: CopyState) => CardPrinting | undefined;
  onChoose: (pull: PullLine, copy: CopyState, instead: CopyState) => void;
  onMove: (pulls: Pull[]) => void;
}) {
  const { deck, pulls, ticked, nameOf } = props;
  const where = useWhere();
  const lineOf = new Map(pulls.flatMap((pull) => pull.picks.map((copy) => [copy.id, pull])));
  const partOf = (copy: CopyState) => lineOf.get(copy.id)?.line.part ?? "main";
  const picks = pulls.flatMap((pull) => pull.picks).sort(byPlace);
  const inHand = picks.filter((copy) => ticked.has(copy.id));
  const without = pulls.reduce((sum, { line, picks }) => sum + line.missing - picks.length, 0);

  function tick(copies: readonly CopyState[], on: boolean) {
    const next = new Set(ticked);
    for (const copy of copies) {
      if (on) next.add(copy.id);
      else next.delete(copy.id);
    }
    props.onTick(next);
  }

  return (
    <View role="group" aria-label={`Pull list for ${deck.name}`} style={styles.list}>
      <Heading>Pull list</Heading>
      <Muted>
        {picks.length === 0
          ? "Nothing left to fetch."
          : "Tick each card once you have it in hand, then move the ticked ones into the deck."}
      </Muted>
      {without > 0 ? (
        <Muted>{`${without} missing ${without === 1 ? "card has" : "cards have"} no copy to fetch outside your decks.`}</Muted>
      ) : null}
      {stacksOf(picks, partOf).map(({ key, first, copies, count }) => {
        const name = nameOf(first.printingId);
        const pull = lineOf.get(first.id);
        const from = `${name} from ${where(first)}`;
        const on = copies.every((copy) => ticked.has(copy.id));
        return (
          <CopyMenu
            key={key}
            what={`${from} on the pull list`}
            options={pull?.options ?? []}
            printingOf={props.printingOf}
            onChoose={(copy) => pull && props.onChoose(pull, copy, first)}
          >
            {(change) => (
              <View style={styles.row}>
                <Tick on={on} name={`Fetched ${from}`} onPress={() => tick(copies, !on)} />
                <View style={styles.card}>
                  <CardRow id={first.printingId} name={name} count={count} detail={where(first)}>
                    <Muted>{describeCopy(first, props.printingOf(first))}</Muted>
                    <>{change}</>
                  </CardRow>
                </View>
              </View>
            )}
          </CopyMenu>
        );
      })}
      {picks.length > 0 ? (
        <Row>
          {inHand.length === picks.length ? (
            <Button label="Untick all" onPress={() => tick(picks, false)} />
          ) : (
            <Button label="Tick all" onPress={() => tick(picks, true)} />
          )}
          <Button
            label={`Move ${inHand.length} ticked into the deck`}
            kind="primary"
            disabled={inHand.length === 0}
            onPress={() =>
              props.onMove(inHand.map((copy) => ({ copyId: copy.id, part: partOf(copy) })))
            }
          />
        </Row>
      ) : null}
    </View>
  );
}

function Tick(props: { on: boolean; name: string; onPress: () => void }) {
  return (
    <Pressable
      role="checkbox"
      aria-checked={props.on}
      aria-label={props.name}
      onPress={props.onPress}
      style={styles.tick}
    >
      <View style={[styles.box, props.on && styles.boxOn]}>
        <Text style={styles.mark}>{props.on ? "✓" : ""}</Text>
      </View>
    </Pressable>
  );
}

const styles = StyleSheet.create({
  list: {
    gap: 8,
    padding: 12,
    borderRadius: 12,
    borderWidth: 1,
    borderColor: colors.border,
  },
  row: { flexDirection: "row", alignItems: "center", gap: 6 },
  card: { flex: 1 },
  tick: { width: 44, height: 44, alignItems: "center", justifyContent: "center" },
  box: {
    width: 24,
    height: 24,
    borderRadius: 6,
    borderWidth: 2,
    borderColor: colors.muted,
    alignItems: "center",
    justifyContent: "center",
  },
  boxOn: { backgroundColor: colors.accent, borderColor: colors.accent },
  mark: { fontFamily: fonts.bodySemibold, fontSize: 14, lineHeight: 18, color: colors.onAccent },
});
