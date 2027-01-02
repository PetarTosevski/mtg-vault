import type { GoldfishZone, PrintingId } from "@mtg/protocol";
import { createContext, use, useEffect, useMemo, useRef, useState } from "react";
import type { ComponentRef, ReactNode } from "react";
import { Animated, PanResponder, StyleSheet, View } from "react-native";
import { CardImage } from "../../card-image.tsx";

/*
 * Dragging a card to a zone (decision mtg-i1y.117): pick it up, carry it, drop
 * it on the battlefield, the hand or a pile. Built on React Native's own
 * PanResponder, which works in the browser and on phones alike. Every move a
 * drag makes has a button too (rule U4): see `Actions` in the table.
 */

type Host = ComponentRef<typeof View>;

interface Held {
  readonly card: string;
  readonly printingId: PrintingId;
}

interface Drag {
  /** The view of a zone, to drop on; null when it is gone. */
  zone(zone: GoldfishZone, view: Host | null): void;
  begin(held: Held, pageX: number, pageY: number): void;
  move(pageX: number, pageY: number): void;
  /** Dropped here; or let go of nowhere (the touch was taken away). */
  end(at: { pageX: number; pageY: number } | null): void;
}

const DragContext = createContext<Drag | null>(null);

/** How far a finger moves before a press becomes a drag. */
const SLOP = 6;

const measured = (view: Host) =>
  new Promise<{ x: number; y: number; width: number; height: number }>((resolve) => {
    view.measureInWindow((x, y, width, height) => resolve({ x, y, width, height }));
  });

/** The table cards are dragged over: shows the card being carried, and says where it was dropped. */
export function DragArea(props: {
  cardWidth: number;
  onDrop: (card: string, zone: GoldfishZone) => void;
  /** The card being carried, or null once it is let go. */
  onCarry: (card: string | null) => void;
  children: ReactNode;
}) {
  const { cardWidth, onDrop, onCarry } = props;
  const root = useRef<Host>(null);
  const origin = useRef({ x: 0, y: 0 });
  const [zones] = useState(() => new Map<GoldfishZone, Host>());
  const [at] = useState(() => new Animated.ValueXY());
  const carried = useRef<Held | null>(null);
  const [held, setHeld] = useState<Held | null>(null);
  const dropped = useRef(onDrop);
  const carrying = useRef(onCarry);
  useEffect(() => {
    dropped.current = onDrop;
    carrying.current = onCarry;
  }, [onDrop, onCarry]);

  const drag = useMemo<Drag>(() => {
    const place = (pageX: number, pageY: number) =>
      at.setValue({
        x: pageX - origin.current.x - cardWidth / 2,
        y: pageY - origin.current.y - cardWidth * 0.7,
      });
    return {
      zone(zone, view) {
        if (view) zones.set(zone, view);
        else zones.delete(zone);
      },
      begin(card, pageX, pageY) {
        carried.current = card;
        place(pageX, pageY);
        setHeld(card);
        carrying.current(card.card);
        // The table may have scrolled since it was last measured.
        root.current?.measureInWindow((x, y) => {
          origin.current = { x, y };
          place(pageX, pageY);
        });
      },
      move: place,
      end(where) {
        const card = carried.current;
        carried.current = null;
        setHeld(null);
        carrying.current(null);
        if (!card || !where) return;
        void Promise.all(
          [...zones].map(async ([zone, view]) => ({ zone, box: await measured(view) })),
        ).then((boxes) => {
          // The smallest zone under the finger: a pile lies within the row of piles.
          const under = boxes
            .filter(
              ({ box }) =>
                where.pageX >= box.x &&
                where.pageX <= box.x + box.width &&
                where.pageY >= box.y &&
                where.pageY <= box.y + box.height,
            )
            .sort((a, b) => a.box.width * a.box.height - b.box.width * b.box.height)[0];
          if (under) dropped.current(card.card, under.zone);
        });
      },
    };
  }, [at, cardWidth, zones]);

  return (
    <DragContext value={drag}>
      <View ref={root} style={styles.area}>
        {props.children}
        {held ? (
          <Animated.View
            pointerEvents="none"
            style={[styles.carried, { transform: at.getTranslateTransform() }]}
          >
            <CardImage id={held.printingId} width={cardWidth} />
          </Animated.View>
        ) : null}
      </View>
    </DragContext>
  );
}

/** A place cards are dropped on. */
export function DropZone(props: { zone: GoldfishZone; style?: object; children: ReactNode }) {
  const drag = use(DragContext);
  return (
    <View ref={(view) => drag?.zone(props.zone, view)} style={props.style} collapsable={false}>
      {props.children}
    </View>
  );
}

/** Makes what it holds something to pick up and carry; a press without moving still reaches it. */
export function Draggable(props: { card: string; printingId: PrintingId; children: ReactNode }) {
  const drag = use(DragContext);
  const { card, printingId } = props;
  const responder = useMemo(
    () =>
      PanResponder.create({
        onMoveShouldSetPanResponderCapture: (_event, gesture) =>
          drag !== null && Math.abs(gesture.dx) + Math.abs(gesture.dy) > SLOP,
        onPanResponderGrant: ({ nativeEvent }) =>
          drag?.begin({ card, printingId }, nativeEvent.pageX, nativeEvent.pageY),
        onPanResponderMove: ({ nativeEvent }) => drag?.move(nativeEvent.pageX, nativeEvent.pageY),
        onPanResponderRelease: ({ nativeEvent }) =>
          drag?.end({ pageX: nativeEvent.pageX, pageY: nativeEvent.pageY }),
        onPanResponderTerminate: () => drag?.end(null),
        // A list that scrolls must not take the card out of the hand.
        onPanResponderTerminationRequest: () => false,
      }),
    [drag, card, printingId],
  );
  return (
    <View {...responder.panHandlers} style={styles.draggable}>
      {props.children}
    </View>
  );
}

const styles = StyleSheet.create({
  area: { flex: 1, position: "relative" },
  carried: { position: "absolute", left: 0, top: 0, zIndex: 50, opacity: 0.9 },
  // In the browser a touch that starts on a card carries it, and scrolls nothing.
  draggable: { touchAction: "none", userSelect: "none" },
});
