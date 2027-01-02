import { castAction, goldfishMana, goldfishZoneOf, manaAction } from "@mtg/core";
import type { DeckState, ManaWay, PlayWay } from "@mtg/core";
import { MANA } from "@mtg/protocol";
import type { GoldfishRecord, GoldfishZone } from "@mtg/protocol";
import { useEffect, useState } from "react";
import type { ReactNode } from "react";
import { Platform, Pressable, StyleSheet, Text, View, useWindowDimensions } from "react-native";
import { CardImage } from "../../card-image.tsx";
import { BoxLink } from "../../shell/BoxLink.tsx";
import { Icon } from "../../shell/icons.tsx";
import { colors, fonts } from "../../theme.ts";
import { useCardNames } from "../../use-card-names.ts";
import { useCardRules, useCardTexts } from "../../use-card-rules.ts";
import { Button, Muted, Row } from "../places/ui.tsx";
import { CardBar, IN_ZONE } from "./CardBar.tsx";
import { DragArea, Draggable, DropZone } from "./drag.tsx";
import { Hand } from "./Hand.tsx";
import { CARD, GAP, HEADER, inRows, tableSizes } from "./layout.ts";
import { ManaMarks, manaInWords } from "./ManaMarks.tsx";
import { Odds } from "./Odds.tsx";
import { PILE_NAMES, Piles } from "./Piles.tsx";
import { TablePanel } from "./TablePanel.tsx";
import type { Goldfish } from "./use-goldfish.ts";

/*
 * The goldfish table (decisions mtg-i1y.117, .123 and .124), laid out as
 * Hearthstone's on a phone: the battlefield in the middle, the hand fanned
 * below it, the piles on the right and the command zone on the left. Cards are
 * dragged; pressing one picks it, and the bar over the table does the same
 * moves (rule U4). Playing a card taps for it as MTG Arena does, and what would
 * be tapped is marked while the card is picked or carried.
 */

const PHASES = { main: "Main phase", combat: "Combat", second: "Second main" } as const;
const NEXT_PHASE = { main: "To combat", combat: "To second main", second: null } as const;
type Panel = "library" | "graveyard" | "exile" | "menu";

export function GoldfishTable(props: {
  deck: DeckState;
  cards: GoldfishRecord["cards"];
  goldfish: Goldfish;
}) {
  const { deck, goldfish } = props;
  const { game, act } = goldfish;
  const screen = useWindowDimensions();
  const [box, setBox] = useState<{ width: number; height: number } | null>(null);
  const opening = game.stage === "opening";
  const { width, height } = box ?? screen;
  const sizes = tableSizes(width, height, opening);

  const printings = [...game.cards.values()].map((card) => card.printingId);
  const nameOf = useCardNames([...printings, ...deck.tokens]);
  const rules = useCardRules(printings);
  const texts = useCardTexts(printings);
  const mana = goldfishMana(game, (id) => ({ rules: rules?.get(id), text: texts?.get(id) }));

  const [picked, setPicked] = useState<string | null>(null);
  const [carried, setCarried] = useState<string | null>(null);
  /** The cards a kept hand puts on the bottom. */
  const [bottom, setBottom] = useState<readonly string[]>([]);
  const [panel, setPanel] = useState<Panel | null>(null);
  /** How many cards of the library are face up, from the top. */
  const [looking, setLooking] = useState(0);
  /** X as chosen for the picked card; null for as much as can be paid. */
  const [chosenX, setChosenX] = useState<number | null>(null);
  const [problem, setProblem] = useState<string | null>(null);
  /** Whether the picked card is asked what to tap for. */
  const [asking, setAsking] = useState(false);
  const [closer, setCloser] = useState(false);

  function pick(ref: string | null) {
    setPicked(ref);
    setChosenX(null);
    setProblem(null);
    setAsking(false);
    setCloser(false);
  }
  const zoneOf = (ref: string) => goldfishZoneOf(game, ref);
  const nameOfCard = (ref: string) => {
    const card = game.cards.get(ref);
    return card ? nameOf(card.printingId) : "A card";
  };
  const typeOf = (ref: string) => {
    const card = game.cards.get(ref);
    return (card && rules?.get(card.printingId)?.typeLine) ?? "";
  };
  const halfName = (ref: string, half: 0 | 1) => {
    const halves = nameOfCard(ref).split(" // ");
    return halves[half] ?? halves[0] ?? "";
  };
  const xFor = (ref: string, play: PlayWay) =>
    play.x ? ((ref === picked ? chosenX : null) ?? mana.mostX(ref, play)) : 0;
  const payFor = (ref: string, play: PlayWay) => mana.payFor(ref, play, xFor(ref, play));

  const move = (card: string, to: GoldfishZone, at?: "top" | "bottom") => {
    act({ type: "move", card, to, ...(at ? { at } : {}) });
    if (to === "library") setLooking(0);
    pick(null);
  };
  /** Down without paying: where the card would go had it been paid for. */
  const putDown = (ref: string) => {
    const paid = zoneOf(ref) === "hand" || zoneOf(ref) === "command";
    move(ref, paid ? (mana.playsOf(ref)[0]?.to ?? "battlefield") : "battlefield");
  };
  function play(ref: string, way: PlayWay) {
    if (way.cost === null) {
      act({
        type: "move",
        card: ref,
        to: "battlefield",
        ...(way.tapped ? { tapped: true as const } : {}),
      });
      pick(null);
      return;
    }
    const payment = payFor(ref, way);
    if (!payment) {
      if (ref !== picked) pick(ref);
      setProblem(`There is not enough mana for ${halfName(ref, way.half)}.`);
      return;
    }
    act(castAction(ref, way, payment));
    pick(null);
  }
  /** Dropped on the battlefield: played if it comes from the hand or the command zone. */
  function dropped(ref: string, zone: GoldfishZone) {
    const from = zoneOf(ref);
    if (opening || from === zone) return;
    if (zone !== "battlefield" || (from !== "hand" && from !== "command")) {
      move(ref, zone);
      return;
    }
    const plays = mana.playsOf(ref);
    const [only] = plays;
    if (!only) putDown(ref);
    else if (plays.length > 1 || only.x) pick(ref);
    else play(ref, only);
  }
  function tapFor(ref: string, way: ManaWay | null) {
    const action = way ? manaAction(game, ref, way) : ({ type: "tap", card: ref } as const);
    if (action) act(action);
    setAsking(false);
    setProblem(action ? null : `${nameOfCard(ref)} needs mana first: tap something else for it.`);
  }
  function press(ref: string) {
    const zone = zoneOf(ref);
    if (opening && game.owed > 0 && zone === "hand") {
      setBottom(
        bottom.includes(ref)
          ? bottom.filter((other) => other !== ref)
          : [...bottom, ref].slice(-game.owed),
      );
      return;
    }
    pick(zone !== "battlefield" && picked === ref ? null : ref);
    if (zone !== "battlefield") return;
    const ways = mana.waysOf(ref);
    const [only] = ways;
    if (!only) act({ type: "tap", card: ref });
    // A creature may be meant to attack, and only the player knows whether a condition is met.
    else if (ways.length > 1 || only.limited || /\bCreature\b/.test(typeOf(ref))) setAsking(true);
    else tapFor(ref, only);
  }

  /** Cards tapped by hand, whose mana still floats, are taken back with Z on a keyboard, as in Arena. */
  const canTakeBack = game.floated.size > 0;
  useEffect(() => {
    if (Platform.OS !== "web" || !canTakeBack) return;
    const onKey = (event: KeyboardEvent) => {
      if (event.key.toLowerCase() === "z" && !event.ctrlKey && !event.metaKey)
        act({ type: "untap-mana" });
    };
    document.addEventListener("keydown", onKey);
    return () => document.removeEventListener("keydown", onKey);
  });

  // What would be tapped for the card that is picked or carried.
  const meant = carried ?? picked;
  const meantZone = meant ? zoneOf(meant) : undefined;
  const meantPlay =
    meant && !opening && (meantZone === "hand" || meantZone === "command")
      ? mana.playsOf(meant)[0]
      : undefined;
  const tapping = new Map(
    (meant && meantPlay ? payFor(meant, meantPlay)?.makes : undefined)?.map((made) => [
      made.card,
      made.adds.join(""),
    ]),
  );

  const card = (ref: string, size: number) => {
    const known = game.cards.get(ref);
    if (!known) return null;
    const zone = zoneOf(ref) ?? "hand";
    const tapped = game.tapped.has(ref);
    const counters = game.counters.get(ref) ?? 0;
    const would = tapping.get(ref);
    const castable = !opening && (zone === "hand" || zone === "command");
    const playable = castable && mana.playsOf(ref).some((way) => mana.payFor(ref, way) !== null);
    const said = [
      `${nameOfCard(ref)}, ${IN_ZONE[zone]}`,
      tapped ? "tapped" : null,
      counters > 0 ? `${counters} ${counters === 1 ? "counter" : "counters"}` : null,
      playable ? "can be played" : null,
      would === undefined ? null : `would be tapped for ${manaInWords(would)}`,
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
          // Held down, a card is picked and shown large without being tapped.
          onLongPress={() => {
            if (opening) return;
            pick(ref);
            setCloser(zone !== "hand");
          }}
          style={[
            styles.card,
            { borderRadius: size * 0.05 + 2 },
            tapped && styles.tapped,
            playable && styles.playable,
            would !== undefined && styles.tapping,
            (picked === ref || bottom.includes(ref)) && styles.picked,
            carried === ref && styles.carried,
          ]}
        >
          <CardImage id={known.printingId} width={size - 4} sharp={zone === "hand"} />
          {counters > 0 ? <Text style={styles.counters}>{counters}</Text> : null}
          {would === undefined ? null : (
            <View style={styles.would}>
              <ManaMarks cost={would} size={20} />
            </View>
          )}
        </Pressable>
      </Draggable>
    );
  };

  const field = game.zones.battlefield;
  const isLand = (ref: string) => /\bLand\b/.test(typeOf(ref));
  const lands = field.filter(isLand);
  const room = sizes.center - 2 * GAP;
  const fit = Math.max(1, Math.floor((room + GAP) / (sizes.field + GAP)));
  const landRows = Math.min(sizes.rows - 1, Math.max(1, Math.ceil(lands.length / fit)));
  const rowOf = (cards: readonly string[]) => {
    const step = Math.min(sizes.field + GAP, (room - sizes.field) / Math.max(1, cards.length - 1));
    return (
      <View key={cards[0]} style={styles.row}>
        {cards.map((ref, at) => (
          <View key={ref} style={at > 0 && { marginLeft: step - sizes.field }}>
            {card(ref, sizes.field)}
          </View>
        ))}
      </View>
    );
  };

  const taxes = game.zones.command.map((ref) => mana.taxOf(ref)).filter((tax) => tax > 0);
  const floats = MANA.flatMap((kind) => {
    const count = game.pool.filter((one) => one.mana === kind).length;
    return count > 0 ? [kind.repeat(count)] : [];
  });
  const pickedZone = picked ? zoneOf(picked) : undefined;
  const nextPhase = NEXT_PHASE[game.phase];

  const pool = (
    <View style={sizes.sideways ? [styles.pool, { width: sizes.side }] : styles.poolRow}>
      {opening || floats.length === 0 ? null : (
        <>
          <View
            role="status"
            accessibilityLabel={`Mana floating: ${floats.map(manaInWords).join(", ")}`}
            style={styles.floats}
          >
            {floats.map((letters) => (
              <ManaMarks key={letters[0]} cost={letters} size={20} />
            ))}
          </View>
          {canTakeBack ? (
            <Button
              label="Untap"
              name="Take back the mana tapped by hand"
              onPress={() => act({ type: "untap-mana" })}
            />
          ) : null}
        </>
      )}
    </View>
  );
  const turn = opening ? null : (
    <>
      {nextPhase ? <Button label={nextPhase} onPress={() => act({ type: "phase" })} /> : null}
      <Button
        label="Next turn"
        kind="primary"
        onPress={() => {
          act({ type: "turn" });
          pick(null);
        }}
      />
    </>
  );
  const hand = (
    <DropZone zone="hand" style={{ width: sizes.handRoom, height: sizes.handShown }}>
      <Hand
        cards={game.zones.hand}
        raised={carried ? null : picked}
        sizes={sizes}
        card={(ref) => card(ref, sizes.hand)}
      />
    </DropZone>
  );

  const start = opening ? (
    <View style={styles.start}>
      <Text style={styles.startText}>
        {game.owed === 0
          ? game.mulligans === 0
            ? "Keep this hand, or take a mulligan."
            : "This mulligan is free: keep these seven, or take another."
          : `Pick ${game.owed} ${game.owed === 1 ? "card" : "cards"} to put on the bottom (${bottom.length} picked), then keep.`}
      </Text>
      <Row>
        <Button
          label={game.owed === 0 ? "Keep" : `Keep ${7 - game.owed}`}
          name="Keep this hand"
          kind="primary"
          disabled={bottom.length !== game.owed}
          onPress={() => {
            act({ type: "keep", bottom: [...bottom] });
            setBottom([]);
            pick(null);
          }}
        />
        <Button
          label="Mulligan"
          name="Take a mulligan"
          disabled={game.owed >= 7}
          onPress={() => {
            act({ type: "mulligan" });
            setBottom([]);
            pick(null);
          }}
        />
      </Row>
    </View>
  ) : null;

  const library = game.zones.library;
  const opened: ReactNode =
    panel === "menu" ? (
      <TablePanel title={deck.name} faded={false} onClose={() => setPanel(null)}>
        <Row>
          <Button
            label="Draw"
            name="Draw a card"
            disabled={opening || library.length === 0}
            onPress={() => act({ type: "draw" })}
          />
          <Button
            label="Untap all"
            disabled={game.tapped.size === 0}
            onPress={() => act({ type: "untap" })}
          />
          <Button
            label="New game"
            name="Shuffle up a new game"
            onPress={() => {
              goldfish.restart();
              pick(null);
              setBottom([]);
              setPanel(null);
            }}
          />
        </Row>
        {opening ? null : (
          <>
            <Muted>Mana by hand, for what the table does not know a card makes:</Muted>
            {([1, -1] as const).map((by) => (
              <Row key={by}>
                {MANA.map((kind) => (
                  <Button
                    key={kind}
                    label={by === 1 ? "+1" : "−1"}
                    name={`${by === 1 ? "Add" : "Take away"} ${manaInWords(kind)} mana`}
                    marks={<ManaMarks cost={kind} />}
                    disabled={by === -1 && !game.pool.some(({ mana: one }) => one === kind)}
                    onPress={() => act({ type: "float", mana: kind, by })}
                  />
                ))}
              </Row>
            ))}
          </>
        )}
        {!opening && deck.tokens.length > 0 ? (
          <>
            <Muted>Make a token:</Muted>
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
          </>
        ) : null}
        <Muted>Opening hand odds:</Muted>
        <Odds cards={props.cards} />
      </TablePanel>
    ) : panel ? (
      <TablePanel
        title={PILE_NAMES[panel]}
        faded={carried !== null}
        onClose={() => {
          setPanel(null);
          setLooking(0);
        }}
      >
        {panel === "library" ? (
          <Row>
            <Button
              label="Draw"
              name="Draw a card"
              disabled={opening || library.length === 0}
              onPress={() => act({ type: "draw" })}
            />
            <Button
              label="Look at the top card"
              disabled={looking >= library.length}
              onPress={() => setLooking(looking + 1)}
            />
            <Button
              label="Search it"
              name="Search the library"
              onPress={() => setLooking(library.length)}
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
          {(panel === "library" ? library.slice(0, looking) : [...game.zones[panel]].reverse()).map(
            (ref) => card(ref, Math.max(sizes.field, 72)),
          )}
        </View>
        {panel === "library" && looking > 0 ? (
          <Muted>The top card is first. Moving one to the library hides them again.</Muted>
        ) : null}
        {panel !== "library" && game.zones[panel].length === 0 ? <Muted>Empty.</Muted> : null}
      </TablePanel>
    ) : null;

  const top = (
    <View style={styles.top}>
      <View style={[styles.left, { width: sizes.left }]}>
        <BoxLink href={`/deck/${deck.id}`} name="Back to the deck" style={styles.tool}>
          <View style={styles.toolInner}>
            <Icon name="back" color={colors.text} />
          </View>
        </BoxLink>
        <Button
          label="Menu"
          name="Open the table's menu"
          expanded={panel === "menu"}
          onPress={() => {
            setPanel(panel === "menu" ? null : "menu");
            pick(null);
          }}
        />
        <Button
          label="Undo"
          name="Take back the last thing done"
          disabled={!goldfish.canUndo}
          onPress={() => {
            goldfish.undo();
            setBottom([]);
            pick(null);
          }}
        />
        {deck.format === "commander" || game.zones.command.length > 0 ? (
          <DropZone zone="command" style={styles.command}>
            {taxes.length > 0 ? (
              <Text style={styles.small}>{`Tax: ${taxes.join(", ")} more`}</Text>
            ) : null}
            {game.zones.command.length === 0 ? (
              <View
                style={[
                  styles.noCommander,
                  { width: sizes.field, height: Math.round(sizes.field * CARD) },
                ]}
              >
                <Text style={styles.small}>Command zone</Text>
              </View>
            ) : (
              game.zones.command.map((ref, at) => (
                <View
                  key={ref}
                  // Partners lie over each other, the name of each showing.
                  style={at > 0 && { marginTop: -Math.round(sizes.field * CARD * 0.72) }}
                >
                  {card(ref, sizes.field)}
                </View>
              ))
            )}
          </DropZone>
        ) : null}
      </View>

      <View style={styles.center}>
        {/* Upright there is room for it above the piles too. */}
        <View style={[styles.header, !sizes.sideways && { marginRight: GAP - sizes.right }]}>
          <Text role="heading" aria-level={1} style={styles.figure}>
            {opening ? "Opening hand" : `Turn ${game.turn}`}
          </Text>
          {opening || !sizes.sideways ? null : (
            <Text style={styles.small}>{PHASES[game.phase]}</Text>
          )}
          <View style={styles.life}>
            <Button label="−1" name="Lose 1 life" onPress={() => act({ type: "life", by: -1 })} />
            <Text style={styles.figure}>{`Life ${game.life}`}</Text>
            <Button label="+1" name="Gain 1 life" onPress={() => act({ type: "life", by: 1 })} />
          </View>
        </View>
        <View style={styles.middle}>
          <DropZone zone="battlefield" style={styles.battlefield}>
            {/* A press beside the cards lets go of the picked one; the bar's Close does the same. */}
            <Pressable
              aria-hidden
              accessible={false}
              focusable={false}
              tabIndex={-1}
              style={styles.behind}
              onPress={() => pick(null)}
            />
            {panel ? null : <Text style={styles.zoneName}>{`Battlefield (${field.length})`}</Text>}
            {start ?? (
              <>
                <View style={styles.rows}>
                  {inRows(
                    field.filter((ref) => !isLand(ref)),
                    fit,
                    sizes.rows - landRows,
                  ).map(rowOf)}
                </View>
                <View style={styles.rows}>{inRows(lands, fit, landRows).map(rowOf)}</View>
              </>
            )}
          </DropZone>
          {sizes.sideways ? opened : null}
        </View>
        {sizes.sideways ? (
          <View style={styles.below}>
            {pool}
            {hand}
            <View style={[styles.turn, { width: sizes.side }]}>{turn}</View>
          </View>
        ) : null}
      </View>

      <View
        style={[styles.right, { width: sizes.right }, !sizes.sideways && { marginTop: HEADER }]}
      >
        <Piles
          game={game}
          width={sizes.pile}
          open={panel}
          onOpen={(pile) => {
            setPanel(panel === pile ? null : pile);
            pick(null);
            setLooking(0);
          }}
        />
      </View>
    </View>
  );

  return (
    <View
      style={styles.table}
      testID="goldfish-table"
      onLayout={({ nativeEvent: { layout } }) =>
        setBox({ width: layout.width, height: layout.height })
      }
    >
      <DragArea cardWidth={sizes.hand} onDrop={dropped} onCarry={setCarried}>
        {/* Under an open panel nothing is left to reach; a card carried out of it needs the table. */}
        <View style={[styles.all, !sizes.sideways && panel && !carried && styles.covered]}>
          {top}
          {sizes.sideways ? null : (
            <>
              <View style={[styles.strip, { height: sizes.strip }]}>
                {pool}
                {turn}
              </View>
              <View style={styles.upright}>{hand}</View>
            </>
          )}
        </View>
        {/* The middle column is narrow upright: what opens takes the whole table. */}
        {sizes.sideways ? null : opened}
        {picked && pickedZone && !opening && !carried ? (
          <CardBar
            game={game}
            mana={mana}
            card={picked}
            zone={pickedZone}
            name={nameOfCard(picked)}
            halfName={(half) => halfName(picked, half)}
            x={meantPlay ? xFor(picked, meantPlay) : 0}
            onX={setChosenX}
            problem={problem}
            ways={asking ? mana.waysOf(picked) : null}
            onPlay={(way) => play(picked, way)}
            onPut={() => putDown(picked)}
            onWay={(way) => tapFor(picked, way)}
            onMove={(to, at) => move(picked, to, at)}
            onCounter={(by) => act({ type: "counter", card: picked, by })}
            closer={closer}
            onCloser={() => setCloser(!closer)}
            onClose={() => pick(null)}
          />
        ) : null}
        {closer && picked ? (
          <View pointerEvents="none" style={styles.closer}>
            <CardImage
              id={game.cards.get(picked)?.printingId ?? printings[0]!}
              width={Math.round(Math.min(260, ((height - 70) / CARD) * 0.95))}
            />
          </View>
        ) : null}
      </DragArea>
    </View>
  );
}

const styles = StyleSheet.create({
  // "clip", which React Native does not know: a browser scrolls a box that only
  // hides, as soon as a card below the edge takes the focus.
  // A mouse would carry selected text in place of a card.
  table: {
    flex: 1,
    userSelect: "none",
    overflow: Platform.OS === "web" ? ("clip" as "hidden") : "hidden",
  },
  all: { flex: 1 },
  covered: { display: "none" },
  top: { flex: 1, flexDirection: "row" },
  left: { padding: GAP, gap: GAP, alignItems: "stretch" },
  tool: { height: 40 },
  toolInner: { height: 40, alignItems: "center", justifyContent: "center" },
  command: { flex: 1, justifyContent: "flex-end", alignItems: "center", gap: 2 },
  noCommander: {
    alignItems: "center",
    justifyContent: "center",
    borderRadius: 5,
    borderWidth: 1,
    borderStyle: "dashed",
    borderColor: colors.border,
  },
  center: { flex: 1, minWidth: 0 },
  right: { paddingVertical: GAP },
  header: { height: HEADER, flexDirection: "row", alignItems: "center", gap: 10 },
  life: { flex: 1, flexDirection: "row", justifyContent: "flex-end", alignItems: "center", gap: 6 },
  figure: { color: colors.text, fontFamily: fonts.display, fontSize: 17 },
  small: { color: colors.muted, fontFamily: fonts.body, fontSize: 12, textAlign: "center" },
  middle: { flex: 1 },
  battlefield: {
    flex: 1,
    padding: GAP,
    gap: GAP,
    justifyContent: "space-between",
    borderRadius: 14,
    borderWidth: 1,
    borderColor: colors.border,
    backgroundColor: colors.surface,
  },
  behind: { position: "absolute", top: 0, bottom: 0, left: 0, right: 0 },
  zoneName: {
    position: "absolute",
    left: 10,
    bottom: 4,
    color: colors.muted,
    fontFamily: fonts.body,
    fontSize: 11,
  },
  rows: { gap: GAP },
  row: { flexDirection: "row", justifyContent: "center" },
  start: { flex: 1, alignItems: "center", justifyContent: "center", gap: 10 },
  startText: {
    color: colors.text,
    fontFamily: fonts.body,
    fontSize: 15,
    textAlign: "center",
  },
  below: { flexDirection: "row", alignItems: "flex-end", zIndex: 30 },
  upright: { alignItems: "center", zIndex: 30 },
  strip: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "flex-end",
    gap: 6,
    paddingHorizontal: GAP,
  },
  pool: { gap: 4, paddingBottom: GAP, alignItems: "flex-start" },
  poolRow: { flex: 1, flexDirection: "row", alignItems: "center", gap: 6 },
  floats: { flexDirection: "row", flexWrap: "wrap", gap: 4, flexShrink: 1 },
  turn: { gap: 4, paddingBottom: GAP, alignItems: "stretch" },
  cards: { flexDirection: "row", flexWrap: "wrap", gap: 6 },
  card: { borderWidth: 2, borderColor: "transparent" },
  tapped: { transform: [{ rotate: "24deg" }], opacity: 0.6 },
  playable: { borderColor: colors.playable },
  tapping: { borderColor: colors.tapping },
  picked: { borderColor: colors.accent },
  carried: { opacity: 0.25 },
  would: { position: "absolute", top: 4, left: 0, right: 0, alignItems: "center" },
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
  closer: {
    position: "absolute",
    top: 60,
    left: 0,
    right: 0,
    zIndex: 35,
    alignItems: "center",
  },
});
