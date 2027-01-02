import type { GoldfishGame, GoldfishMana, ManaWay, PlayWay } from "@mtg/core";
import type { GoldfishZone } from "@mtg/protocol";
import { ScrollView, StyleSheet, Text, View } from "react-native";
import { colors, fonts } from "../../theme.ts";
import { Button } from "../places/ui.tsx";
import { ManaMarks, manaInWords } from "./ManaMarks.tsx";

/** Where a card is, as its button says it. */
export const IN_ZONE: Readonly<Record<GoldfishZone, string>> = {
  library: "in the library",
  hand: "in hand",
  battlefield: "on the battlefield",
  graveyard: "in the graveyard",
  exile: "in exile",
  command: "in the command zone",
};

export interface CardBarProps {
  game: GoldfishGame;
  mana: GoldfishMana;
  card: string;
  zone: GoldfishZone;
  /** The name of the card, or of one half of it. */
  name: string;
  halfName: (half: 0 | 1) => string;
  /** What X is, and how to change it. */
  x: number;
  onX: (x: number) => void;
  /** Why the last thing asked could not be done. */
  problem: string | null;
  /** The ways to tap it, when it must be said which. */
  ways: readonly ManaWay[] | null;
  onPlay: (play: PlayWay) => void;
  /** Onto the battlefield (a spell into the graveyard) without paying. */
  onPut: () => void;
  onWay: (way: ManaWay | null) => void;
  onMove: (to: GoldfishZone, at?: "top" | "bottom") => void;
  onCounter: (by: 1 | -1) => void;
  closer: boolean;
  onCloser: () => void;
  onClose: () => void;
}

/** What can be done with the picked card, over the top of the table: all a drag does and more (rule U4). */
export function CardBar(props: CardBarProps) {
  const { game, mana, card, zone, name, x } = props;
  const paid = zone === "hand" || zone === "command";
  const plays = paid ? mana.playsOf(card) : [];
  const tax = mana.taxOf(card);
  return (
    <View style={styles.bar} testID="card-bar">
      {props.problem ? (
        <Text role="alert" style={styles.problem}>
          {props.problem}
        </Text>
      ) : null}
      <ScrollView horizontal contentContainerStyle={styles.inside}>
        <Button label="Close" name={`Close ${name}`} onPress={props.onClose} />
        {props.ways ? (
          <>
            {props.ways.map((way) => {
              const costs = [
                way.costs.length > 0 ? `for ${way.costs.length} mana` : null,
                way.life > 0 ? `for ${way.life} life` : null,
                way.gone ? "giving it up" : null,
              ].filter((cost) => cost !== null);
              return (
                <Button
                  key={JSON.stringify(way)}
                  label={["Tap", ...costs].join(" ")}
                  name={[`Tap ${name} for`, manaInWords(way.adds.join("")), ...costs].join(" ")}
                  marks={<ManaMarks cost={way.adds.join("")} />}
                  onPress={() => props.onWay(way)}
                />
              );
            })}
            <Button
              label="Just tap"
              name={`Tap ${name} without mana`}
              onPress={() => props.onWay(null)}
            />
          </>
        ) : null}
        {plays.some((play) => play.x) ? (
          <>
            <Button
              label="−1"
              name="Make X 1 less"
              disabled={x === 0}
              onPress={() => props.onX(x - 1)}
            />
            <Text style={styles.x}>{`X = ${x}`}</Text>
            <Button
              label="+1"
              name="Make X 1 more"
              disabled={x >= 99}
              onPress={() => props.onX(x + 1)}
            />
          </>
        ) : null}
        {plays.map((play) => {
          const half = plays.length > 1 ? props.halfName(play.half) : name;
          const cost = `${play.cost ?? ""}${tax > 0 && play.cost !== null ? `{${tax}}` : ""}`;
          return (
            <Button
              key={play.half}
              kind="primary"
              label={plays.length > 1 ? half : "Play"}
              name={`Play ${half}${cost ? `, which costs ${cost}` : ""}`}
              marks={cost ? <ManaMarks cost={cost} /> : null}
              onPress={() => props.onPlay(play)}
            />
          );
        })}
        {zone !== "battlefield" ? (
          <Button
            label={paid && plays.length > 0 ? "Put down unpaid" : "Battlefield"}
            name={`Put ${name} down without paying`}
            onPress={props.onPut}
          />
        ) : (
          <>
            <Button
              label="+1 counter"
              name={`Put a counter on ${name}`}
              onPress={() => props.onCounter(1)}
            />
            <Button
              label="−1 counter"
              name={`Take a counter off ${name}`}
              disabled={!game.counters.has(card)}
              onPress={() => props.onCounter(-1)}
            />
          </>
        )}
        {(["hand", "graveyard", "exile"] as const)
          .filter((to) => to !== zone)
          .map((to) => (
            <Button
              key={to}
              label={to === "hand" ? "Hand" : to === "exile" ? "Exile" : "Graveyard"}
              name={`Move ${name} to ${to === "hand" ? "the hand" : to === "exile" ? "exile" : "the graveyard"}`}
              onPress={() => props.onMove(to)}
            />
          ))}
        <Button
          label="Library top"
          name={`Put ${name} on top of the library`}
          onPress={() => props.onMove("library", "top")}
        />
        <Button
          label="Library bottom"
          name={`Put ${name} on the bottom of the library`}
          onPress={() => props.onMove("library", "bottom")}
        />
        {game.cards.get(card)?.command && zone !== "command" ? (
          <Button
            label="Command zone"
            name={`Return ${name} to the command zone`}
            onPress={() => props.onMove("command")}
          />
        ) : null}
        {zone === "hand" ? null : (
          <Button
            label="Read it"
            name={`Look closer at ${name}`}
            expanded={props.closer}
            onPress={props.onCloser}
          />
        )}
      </ScrollView>
    </View>
  );
}

const styles = StyleSheet.create({
  bar: {
    position: "absolute",
    top: 0,
    left: 0,
    right: 0,
    zIndex: 40,
    paddingVertical: 4,
    backgroundColor: colors.bar,
    borderBottomWidth: 1,
    borderColor: colors.border,
  },
  inside: { paddingHorizontal: 8, gap: 6, alignItems: "center" },
  problem: {
    paddingHorizontal: 12,
    paddingBottom: 4,
    color: colors.danger,
    fontFamily: fonts.bodyMedium,
    fontSize: 14,
  },
  x: { color: colors.text, fontFamily: fonts.bodySemibold, fontSize: 15 },
});
