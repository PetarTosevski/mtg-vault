import { goldfishZoneOf } from "@mtg/core";
import type { DeckState } from "@mtg/core";
import type { CardRules, GoldfishZone, PrintingId } from "@mtg/protocol";
import { useState } from "react";
import { Pressable, StyleSheet, Text, View, useWindowDimensions } from "react-native";
import { CardImage } from "../../card-image.tsx";
import { WIDE, colors, fonts } from "../../theme.ts";
import { useCardNames } from "../../use-card-names.ts";
import { useCardRules } from "../../use-card-rules.ts";
import { Button, Muted, Row } from "../places/ui.tsx";
import { DragArea, Draggable, DropZone } from "./drag.tsx";
import type { Goldfish } from "./use-goldfish.ts";

/*
 * The goldfish table (decision mtg-i1y.117): the battlefield, the hand and the
 * piles. Cards are dragged between them; pressing a card picks it, and the row
 * of buttons under the table does the same moves (rule U4). Pressing a card on
 * the battlefield also taps or untaps it.
 */

const ZONE_NAMES: Readonly<Record<GoldfishZone, string>> = {
  library: "Library",
  hand: "Hand",
  battlefield: "Battlefield",
  graveyard: "Graveyard",
  exile: "Exile",
  command: "Command zone",
};
/** Where a card is, as its button says it. */
const IN_ZONE: Readonly<Record<GoldfishZone, string>> = {
  library: "in the library",
  hand: "in hand",
  battlefield: "on the battlefield",
  graveyard: "in the graveyard",
  exile: "in exile",
  command: "in the command zone",
};
const PILES: readonly GoldfishZone[] = ["command", "library", "graveyard", "exile"];
const isLand = (rules: CardRules | undefined) => /\bLand\b/.test(rules?.typeLine ?? "");

export function GoldfishTable({ deck, goldfish }: { deck: DeckState; goldfish: Goldfish }) {
  const { game, act } = goldfish;
  const { width } = useWindowDimensions();
  const wide = width >= WIDE;
  const cardWidth = wide ? 92 : Math.max(52, Math.min(72, Math.floor((width - 48) / 5)));
  const printings = [...game.cards.values()].map((card) => card.printingId);
  const nameOf = useCardNames([...printings, ...deck.tokens]);
  const rules = useCardRules(printings);
  const [picked, setPicked] = useState<string | null>(null);
  /** The cards a kept hand puts on the bottom. */
  const [bottom, setBottom] = useState<readonly string[]>([]);
  const [open, setOpen] = useState<GoldfishZone | null>(null);
  /** How many cards of the library are face up, from the top. */
  const [looking, setLooking] = useState(0);

  const opening = game.stage === "opening";
  const nameOfCard = (ref: string) => {
    const card = game.cards.get(ref);
    return card ? nameOf(card.printingId) : "A card";
  };
  const move = (card: string, to: GoldfishZone, at?: "top" | "bottom") => {
    act({ type: "move", card, to, ...(at ? { at } : {}) });
    if (to === "library") setLooking(0);
  };
  function press(ref: string) {
    const zone = goldfishZoneOf(game, ref);
    if (opening && game.owed > 0 && zone === "hand") {
      setBottom(
        bottom.includes(ref)
          ? bottom.filter((other) => other !== ref)
          : [...bottom, ref].slice(-game.owed),
      );
      return;
    }
    setPicked(ref);
    if (zone === "battlefield") act({ type: "tap", card: ref });
  }
  const card = (ref: string, size = cardWidth) => {
    const known = game.cards.get(ref);
    if (!known) return null;
    const zone = goldfishZoneOf(game, ref) ?? "hand";
    const tapped = game.tapped.has(ref);
    const counters = game.counters.get(ref) ?? 0;
    const name = nameOfCard(ref);
    const said = [
      `${name}, ${IN_ZONE[zone]}`,
      tapped ? "tapped" : null,
      counters > 0 ? `${counters} ${counters === 1 ? "counter" : "counters"}` : null,
      bottom.includes(ref) ? "going to the bottom" : null,
    ];
    return (
      <Draggable key={ref} card={ref} printingId={known.printingId}>
        <Pressable
          role="button"
          accessibilityLabel={said.filter((part) => part !== null).join(", ")}
          accessibilityState={{ selected: picked === ref }}
          aria-pressed={picked === ref}
          onPress={() => press(ref)}
          style={[
            styles.card,
            tapped && styles.tapped,
            (picked === ref || bottom.includes(ref)) && styles.picked,
          ]}
        >
          <CardImage id={known.printingId} width={size} />
          {counters > 0 ? <Text style={styles.counters}>{counters}</Text> : null}
        </Pressable>
      </Draggable>
    );
  };

  const field = game.zones.battlefield;
  const landOf = (ref: string) => isLand(rules?.get(game.cards.get(ref)?.printingId as PrintingId));
  const pickedZone = picked ? goldfishZoneOf(game, picked) : undefined;
  const tax = game.casts * 2;
  return (
    <DragArea
      cardWidth={cardWidth}
      onDrop={(ref, zone) => {
        if (!opening) move(ref, zone);
      }}
    >
      <View style={styles.table}>
        <Row>
          <Text style={styles.figure}>{opening ? "Opening hand" : `Turn ${game.turn}`}</Text>
          <Button label="−" name="Lose 1 life" onPress={() => act({ type: "life", by: -1 })} />
          <Text style={styles.figure}>{`Life ${game.life}`}</Text>
          <Button label="+" name="Gain 1 life" onPress={() => act({ type: "life", by: 1 })} />
        </Row>
        {opening ? (
          <>
            <Muted>
              {game.owed === 0
                ? game.mulligans === 0
                  ? "Keep this hand, or take a mulligan."
                  : "This mulligan is free: keep these seven, or take another."
                : `Pick ${game.owed} ${game.owed === 1 ? "card" : "cards"} to put on the bottom (${bottom.length} picked), then keep.`}
            </Muted>
            <Row>
              <Button
                label={game.owed === 0 ? "Keep" : `Keep ${7 - game.owed}`}
                name="Keep this hand"
                kind="primary"
                disabled={bottom.length !== game.owed}
                onPress={() => {
                  act({ type: "keep", bottom: [...bottom] });
                  setBottom([]);
                }}
              />
              <Button
                label="Mulligan"
                name="Take a mulligan"
                disabled={game.owed >= 7}
                onPress={() => {
                  act({ type: "mulligan" });
                  setBottom([]);
                }}
              />
            </Row>
          </>
        ) : (
          <Row>
            <Button label="Next turn" kind="primary" onPress={() => act({ type: "turn" })} />
            <Button
              label="Draw"
              name="Draw a card"
              disabled={game.zones.library.length === 0}
              onPress={() => act({ type: "draw" })}
            />
            <Button
              label="Untap all"
              disabled={game.tapped.size === 0}
              onPress={() => {
                for (const ref of game.tapped) act({ type: "tap", card: ref });
              }}
            />
          </Row>
        )}

        <DropZone zone="battlefield" style={styles.battlefield}>
          <Text style={styles.zoneName}>{`Battlefield (${field.length})`}</Text>
          <View style={styles.cards}>
            {field.filter((ref) => !landOf(ref)).map((ref) => card(ref))}
          </View>
          <View style={styles.cards}>{field.filter(landOf).map((ref) => card(ref))}</View>
          {field.length === 0 && !opening ? <Muted>Drag a card here to play it.</Muted> : null}
        </DropZone>

        <View style={styles.piles}>
          {PILES.filter(
            (zone) => zone !== "command" || game.zones.command.length > 0 || tax > 0,
          ).map((zone) => {
            const cards = game.zones[zone];
            const top = zone === "library" ? undefined : cards.at(-1);
            return (
              <DropZone key={zone} zone={zone} style={styles.pile}>
                <Button
                  label={`${ZONE_NAMES[zone]} ${cards.length}`}
                  name={`${ZONE_NAMES[zone]}: ${cards.length} ${cards.length === 1 ? "card" : "cards"}`}
                  expanded={open === zone}
                  onPress={() => {
                    setOpen(open === zone ? null : zone);
                    setLooking(0);
                  }}
                />
                {zone === "command" ? (
                  <>
                    <View style={styles.cards}>{cards.map((ref) => card(ref))}</View>
                    {tax > 0 ? <Muted>{`Tax: ${tax} more`}</Muted> : null}
                  </>
                ) : top ? (
                  card(top)
                ) : (
                  <View style={[styles.empty, { width: cardWidth, height: cardWidth * 1.395 }]} />
                )}
              </DropZone>
            );
          })}
        </View>

        {open && open !== "command" ? (
          <View style={styles.opened}>
            <Text style={styles.zoneName}>{ZONE_NAMES[open]}</Text>
            {open === "library" ? (
              <Row>
                <Button
                  label="Look at the top card"
                  disabled={looking >= game.zones.library.length}
                  onPress={() => setLooking(looking + 1)}
                />
                <Button
                  label="Search it"
                  name="Search the library"
                  onPress={() => setLooking(game.zones.library.length)}
                />
                <Button
                  label="Shuffle"
                  name="Shuffle the library"
                  onPress={() => {
                    act({ type: "shuffle" });
                    setLooking(0);
                  }}
                />
              </Row>
            ) : null}
            <View style={styles.cards}>
              {(open === "library"
                ? game.zones.library.slice(0, looking)
                : [...game.zones[open]].reverse()
              ).map((ref) => card(ref))}
            </View>
            {open === "library" && looking > 0 ? (
              <Muted>The top card is first. Moving one to the library hides them again.</Muted>
            ) : null}
            {open !== "library" && game.zones[open].length === 0 ? <Muted>Empty.</Muted> : null}
          </View>
        ) : null}

        <DropZone zone="hand" style={styles.hand}>
          <Text style={styles.zoneName}>{`Hand (${game.zones.hand.length})`}</Text>
          <View style={styles.cards}>{game.zones.hand.map((ref) => card(ref))}</View>
        </DropZone>

        {picked && pickedZone && !opening ? (
          <View style={styles.actions}>
            <Text style={styles.zoneName}>{`${nameOfCard(picked)}, ${IN_ZONE[pickedZone]}`}</Text>
            <Row>
              {pickedZone === "battlefield" ? (
                <>
                  <Button
                    label="+1 counter"
                    name={`Put a counter on ${nameOfCard(picked)}`}
                    onPress={() => act({ type: "counter", card: picked, by: 1 })}
                  />
                  <Button
                    label="−1 counter"
                    name={`Take a counter off ${nameOfCard(picked)}`}
                    disabled={!game.counters.has(picked)}
                    onPress={() => act({ type: "counter", card: picked, by: -1 })}
                  />
                </>
              ) : (
                <Button
                  label="Play"
                  name={`Put ${nameOfCard(picked)} on the battlefield`}
                  kind="primary"
                  onPress={() => move(picked, "battlefield")}
                />
              )}
              {(["hand", "graveyard", "exile"] as const)
                .filter((zone) => zone !== pickedZone)
                .map((zone) => (
                  <Button
                    key={zone}
                    label={ZONE_NAMES[zone]}
                    name={`Move ${nameOfCard(picked)} to ${zone === "hand" ? "the hand" : zone === "exile" ? "exile" : "the graveyard"}`}
                    onPress={() => move(picked, zone)}
                  />
                ))}
              <Button
                label="Library top"
                name={`Put ${nameOfCard(picked)} on top of the library`}
                onPress={() => move(picked, "library", "top")}
              />
              <Button
                label="Library bottom"
                name={`Put ${nameOfCard(picked)} on the bottom of the library`}
                onPress={() => move(picked, "library", "bottom")}
              />
              {game.cards.get(picked)?.command && pickedZone !== "command" ? (
                <Button
                  label="Command zone"
                  name={`Return ${nameOfCard(picked)} to the command zone`}
                  onPress={() => move(picked, "command")}
                />
              ) : null}
            </Row>
          </View>
        ) : null}

        {!opening && deck.tokens.length > 0 ? (
          <View style={styles.actions}>
            <Text style={styles.zoneName}>Make a token</Text>
            <Row>
              {deck.tokens.map((id) => (
                <Button
                  key={id}
                  label={nameOf(id)}
                  name={`Make a ${nameOf(id)} token`}
                  onPress={() => act({ type: "token", printingId: id })}
                />
              ))}
            </Row>
          </View>
        ) : null}

        <Row>
          <Button
            label="Step back"
            name="Take back the last thing done"
            disabled={!goldfish.canUndo}
            onPress={() => {
              goldfish.undo();
              setBottom([]);
            }}
          />
          <Button
            label="New game"
            name="Shuffle up a new game"
            onPress={() => {
              goldfish.restart();
              setPicked(null);
              setBottom([]);
              setOpen(null);
            }}
          />
        </Row>
      </View>
    </DragArea>
  );
}

const styles = StyleSheet.create({
  table: { gap: 12 },
  figure: { color: colors.text, fontFamily: fonts.display, fontSize: 18, alignSelf: "center" },
  zoneName: { color: colors.muted, fontFamily: fonts.body, fontSize: 13 },
  battlefield: {
    minHeight: 180,
    gap: 8,
    padding: 8,
    borderRadius: 12,
    borderWidth: 1,
    borderColor: colors.border,
    backgroundColor: colors.surface,
  },
  hand: {
    minHeight: 110,
    gap: 8,
    padding: 8,
    borderRadius: 12,
    borderWidth: 1,
    borderColor: colors.accent,
  },
  cards: { flexDirection: "row", flexWrap: "wrap", gap: 6 },
  piles: { flexDirection: "row", flexWrap: "wrap", gap: 8 },
  pile: {
    gap: 6,
    padding: 6,
    alignItems: "center",
    borderRadius: 12,
    borderWidth: 1,
    borderColor: colors.border,
  },
  empty: { borderRadius: 4, borderWidth: 1, borderColor: colors.border, borderStyle: "dashed" },
  opened: { gap: 8, padding: 8, borderRadius: 12, backgroundColor: colors.surface },
  actions: { gap: 6 },
  card: { borderRadius: 5, borderWidth: 2, borderColor: "transparent" },
  tapped: { transform: [{ rotate: "24deg" }], opacity: 0.6 },
  picked: { borderColor: colors.accent },
  counters: {
    position: "absolute",
    right: 2,
    bottom: 2,
    minWidth: 22,
    paddingHorizontal: 4,
    borderRadius: 11,
    textAlign: "center",
    color: colors.onAccent,
    backgroundColor: colors.accent,
    fontFamily: fonts.body,
    fontSize: 13,
  },
});
