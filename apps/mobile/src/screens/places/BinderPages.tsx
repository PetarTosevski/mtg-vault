import type { CopyState, Vault } from "@mtg/core";
import { BINDER_COLUMNS, BINDER_ROWS } from "@mtg/protocol";
import type { BinderId, BinderPocket, PrintingId } from "@mtg/protocol";
import { useEffect, useRef, useState } from "react";
import {
  Animated,
  Easing,
  Image,
  PanResponder,
  Pressable,
  StyleSheet,
  Text,
  View,
} from "react-native";
import type { PanResponderGestureState, ViewStyle } from "react-native";
import { cardImageUrl } from "../../card-image.tsx";
import { colors, fonts } from "../../theme.ts";
import { useReducedMotion } from "../../use-reduced-motion.ts";
import { marksAfterName } from "./marks.tsx";
import { Button, Muted } from "./ui.tsx";

type Direction = "next" | "previous";

/** How long a page takes to turn by itself (canvas "Mobile · Binder"). */
const TURN_MS = 620;
/** How far a page must be dragged, as a share of a whole turn, to go over when let go. */
const ENOUGH = 0.3;
/** A sideways move this long, in pixels, is a drag and no longer a tap on a card. */
const DRAG = 8;

/**
 * A binder's pages (tracer D2, canvas "Mobile · Binder (page turn)"): sleeves on
 * three rings, turned by dragging the page or with the buttons, which say the
 * same (rule U4). With reduced motion the page changes at once (rule U3).
 */
export function BinderPages(props: {
  vault: Vault;
  binderId: BinderId;
  lastPage: number;
  nameOf: (id: PrintingId) => string;
  onOpen: (copy: CopyState) => void;
}) {
  const { lastPage } = props;
  const reduced = useReducedMotion();
  const [page, setPage] = useState(1);
  const [turning, setTurning] = useState<Direction | null>(null);
  const [width, setWidth] = useState(0);
  /** How far over the loose page is: 0 lies on the right, 1 has gone over the rings. */
  const [over] = useState(() => new Animated.Value(0));
  /** Whether this touch has dragged the page: then letting go is no tap on a card. */
  const dragged = useRef(false);

  const canTurn = (way: Direction) => (way === "next" ? page < lastPage : page > 1);

  function settle(way: Direction, done: boolean, from: number) {
    const target = (way === "next") === done ? 1 : 0;
    Animated.timing(over, {
      toValue: target,
      duration: Math.max(120, TURN_MS * Math.abs(target - from)),
      easing: Easing.bezier(0.32, 0.72, 0.24, 1),
      useNativeDriver: false,
    }).start(() => {
      if (done) setPage((p) => (way === "next" ? p + 1 : p - 1));
      setTurning(null);
      over.setValue(0);
    });
  }

  function turn(way: Direction) {
    if (turning || !canTurn(way)) return;
    if (reduced) {
      setPage((p) => (way === "next" ? p + 1 : p - 1));
      return;
    }
    const from = way === "next" ? 0 : 1;
    over.setValue(from);
    setTurning(way);
    settle(way, true, from);
  }

  /** The way a drag is turning the page; null between drags. */
  const dragging = useRef<Direction | null>(null);
  const share = (way: Direction, dx: number) => {
    const moved = Math.min(1, Math.max(0, (way === "next" ? -dx : dx) / width));
    return way === "next" ? moved : 1 - moved;
  };
  const onDrag = {
    /** Whether this movement turns a page, remembering which way: the grant that follows counts from 0 again. */
    starts: ({ dx, dy }: PanResponderGestureState) => {
      const way = dx < 0 ? "next" : "previous";
      const sideways = Math.abs(dx) > DRAG && Math.abs(dx) > Math.abs(dy);
      if (turning || width === 0 || !sideways || !canTurn(way)) return false;
      dragging.current = way;
      return true;
    },
    begin: () => {
      const way = dragging.current;
      dragged.current = true;
      if (!way || reduced) return;
      over.setValue(way === "next" ? 0 : 1);
      setTurning(way);
    },
    move: ({ dx }: PanResponderGestureState) => {
      if (dragging.current && !reduced) over.setValue(share(dragging.current, dx));
    },
    end: (dx: number) => {
      const way = dragging.current;
      dragging.current = null;
      if (!way) return;
      const now = share(way, dx);
      const enough = way === "next" ? now > ENOUGH : now < 1 - ENOUGH;
      if (!reduced) settle(way, enough, now);
      else if (enough) turn(way);
    },
  };
  // The responder lives as long as the binder; it asks for what holds now.
  const latest = useRef(onDrag);
  useEffect(() => {
    latest.current = onDrag;
  });
  // Its handlers read the refs when a gesture happens, never while rendering.
  // eslint-disable-next-line react-hooks/refs
  const [drag] = useState(() =>
    PanResponder.create({
      onStartShouldSetPanResponderCapture: () => {
        dragged.current = false;
        return false;
      },
      onMoveShouldSetPanResponderCapture: (_, gesture) => latest.current.starts(gesture),
      onPanResponderGrant: () => latest.current.begin(),
      onPanResponderMove: (_, gesture) => latest.current.move(gesture),
      onPanResponderRelease: (_, { dx }) => latest.current.end(dx),
      onPanResponderTerminationRequest: () => false,
      onPanResponderTerminate: () => latest.current.end(0),
    }),
  );

  const sheet = (number: number, live: boolean) => (
    <Sheet
      {...props}
      page={number}
      live={live}
      onOpen={(copy) => {
        if (!dragged.current) props.onOpen(copy);
      }}
    />
  );
  const under = turning === "next" ? page + 1 : page;
  const loose = turning === "previous" ? page - 1 : page;
  const angle = over.interpolate({ inputRange: [0, 1], outputRange: ["0deg", "-180deg"] });
  const back = over.interpolate({ inputRange: [0, 1], outputRange: ["180deg", "0deg"] });
  return (
    <View style={styles.all}>
      <View role="group" aria-label={`Page ${page} of ${lastPage}`} style={styles.binder}>
        <View aria-hidden style={styles.stitching} />
        <View aria-hidden style={styles.spine} />
        <View aria-hidden style={[styles.stack, styles.lower]} />
        <View aria-hidden style={[styles.stack, styles.upper]} />
        <View
          style={[styles.pages, PAN_VERTICALLY]}
          onLayout={({ nativeEvent }) => setWidth(nativeEvent.layout.width)}
          {...drag.panHandlers}
        >
          {turning ? (
            <>
              {sheet(under, false)}
              <Shade opacity={over.interpolate({ inputRange: [0, 1], outputRange: [0.5, 0] })} />
              <Animated.View
                aria-hidden
                style={[styles.leaf, { transform: [{ perspective: 1600 }, { rotateY: angle }] }]}
              >
                {sheet(loose, false)}
                <Shade
                  opacity={over.interpolate({
                    inputRange: [0, 0.5, 1],
                    outputRange: [0, 0.4, 0.4],
                  })}
                />
              </Animated.View>
              <Animated.View
                aria-hidden
                style={[
                  styles.leaf,
                  styles.leafBack,
                  {
                    transform: [{ perspective: 1600 }, { rotateY: back }, { translateX: "-100%" }],
                  },
                ]}
              />
            </>
          ) : (
            sheet(page, true)
          )}
        </View>
        <View aria-hidden style={styles.rings}>
          {[1, 2, 3].map((ring) => (
            <View key={ring} style={styles.ring} />
          ))}
        </View>
      </View>
      <View style={styles.turns}>
        <Button
          label="‹ Back"
          name="Previous page"
          disabled={!canTurn("previous")}
          onPress={() => turn("previous")}
        />
        <View style={styles.where}>
          <Text aria-live="polite" style={styles.page}>{`Page ${page} of ${lastPage}`}</Text>
          <Muted>Drag the page to turn it</Muted>
        </View>
        <Button
          label="Next ›"
          name="Next page"
          disabled={!canTurn("next")}
          onPress={() => turn("next")}
        />
      </View>
    </View>
  );
}

/** One page of nine sleeves; `live` once it lies still and its cards can be opened. */
function Sheet(props: {
  vault: Vault;
  binderId: BinderId;
  page: number;
  live: boolean;
  nameOf: (id: PrintingId) => string;
  onOpen: (copy: CopyState) => void;
}) {
  const { vault, binderId, page, live, nameOf, onOpen } = props;
  const numbers = (count: number) => Array.from({ length: count }, (_, n) => n + 1);
  return (
    <View aria-hidden={!live} style={styles.sheet}>
      {numbers(BINDER_ROWS).map((row) => (
        <View key={row} style={styles.row}>
          {numbers(BINDER_COLUMNS).map((column) => {
            const pocket: BinderPocket = { kind: "binder", binderId, page, row, column };
            const copy = vault.occupantOf(pocket);
            const place = `Page ${page}, row ${row}, column ${column}`;
            if (!copy || !live)
              return (
                <View
                  key={column}
                  {...(live ? { role: "img", "aria-label": `${place}: empty` } : {})}
                  style={styles.sleeve}
                >
                  {copy ? <Card copy={copy} name={nameOf(copy.printingId)} /> : null}
                </View>
              );
            const name = nameOf(copy.printingId);
            return (
              <Pressable
                key={column}
                role="button"
                aria-label={`${place}: ${name}${marksAfterName(copy)}`}
                onPress={() => onOpen(copy)}
                style={styles.sleeve}
              >
                <Card copy={copy} name={name} />
              </Pressable>
            );
          })}
        </View>
      ))}
    </View>
  );
}

function Card({ copy, name }: { copy: CopyState; name: string }) {
  const { finish } = copy.attributes;
  const { lent, forSale, forTrade } = copy.marks;
  const badges = [
    ...(lent ? ["LENT"] : []),
    ...(forSale ? ["SALE"] : []),
    ...(forTrade ? ["TRADE"] : []),
  ];
  const [failed, setFailed] = useState(false);
  return (
    <View style={styles.card}>
      {/* The name stands in when the picture cannot load (offline). */}
      {failed ? (
        <Text numberOfLines={3} style={styles.name}>
          {name}
        </Text>
      ) : (
        <Image
          source={{ uri: cardImageUrl(copy.printingId) }}
          alt=""
          accessibilityIgnoresInvertColors
          onError={() => setFailed(true)}
          style={styles.image}
        />
      )}
      {finish === "nonfoil" ? null : (
        <Text style={styles.foil}>{finish === "foil" ? "FOIL" : "ETCHED"}</Text>
      )}
      {badges.length > 0 ? (
        <View style={styles.badges}>
          {badges.map((badge) => (
            <Text key={badge} style={styles.badge}>
              {badge}
            </Text>
          ))}
        </View>
      ) : null}
    </View>
  );
}

const Shade = ({ opacity }: { opacity: Animated.AnimatedInterpolation<number> }) => (
  <Animated.View aria-hidden style={[styles.shade, { opacity }]} />
);

/** On the web, up and down still scrolls the screen while sideways turns the page. */
const PAN_VERTICALLY = { touchAction: "pan-y", userSelect: "none" } as ViewStyle;

const fill = { position: "absolute", top: 0, right: 0, bottom: 0, left: 0 } as const;
const PAPER_CORNERS = {
  borderTopLeftRadius: 3,
  borderBottomLeftRadius: 3,
  borderTopRightRadius: 8,
  borderBottomRightRadius: 8,
} as const;

const styles = StyleSheet.create({
  all: { gap: 14, width: "100%", maxWidth: 560, alignSelf: "center" },
  binder: {
    aspectRatio: 370 / 486,
    borderRadius: 14,
    backgroundColor: "#1E1A1C",
    borderWidth: 1,
    borderColor: "#3A3236",
    overflow: "hidden",
  },
  stitching: {
    position: "absolute",
    top: 9,
    right: 9,
    bottom: 9,
    left: 9,
    borderRadius: 9,
    borderWidth: 1,
    borderStyle: "dashed",
    borderColor: "#4A3F44",
  },
  spine: {
    position: "absolute",
    top: 0,
    bottom: 0,
    left: 0,
    width: 34,
    backgroundColor: "#171315",
    borderRightWidth: 1,
    borderColor: "#2C2528",
  },
  // The pages below, showing at the edge.
  stack: { position: "absolute", ...PAPER_CORNERS },
  lower: { left: 52, right: 12, top: 22, bottom: 12, backgroundColor: "#CFCBD2" },
  upper: { left: 50, right: 15, top: 19, bottom: 15, backgroundColor: "#E1DEE4" },
  pages: { position: "absolute", left: 48, right: 18, top: 16, bottom: 18 },
  sheet: {
    ...fill,
    ...PAPER_CORNERS,
    backgroundColor: "#ECEAEE",
    paddingVertical: 12,
    paddingRight: 12,
    paddingLeft: 26,
    gap: 8,
  },
  leaf: { ...fill, transformOrigin: "0% 50%", backfaceVisibility: "hidden" },
  leafBack: { backgroundColor: "#DEDBE1", borderRadius: 3 },
  shade: { ...fill, ...PAPER_CORNERS, backgroundColor: "#000000", pointerEvents: "none" },
  row: { flex: 1, flexDirection: "row", gap: 8 },
  sleeve: {
    flex: 1,
    minWidth: 44,
    minHeight: 44,
    padding: 4,
    borderRadius: 5,
    backgroundColor: "#D9D6DD",
    borderWidth: 1,
    borderColor: "#F6F4F8",
    alignItems: "center",
    justifyContent: "center",
  },
  card: {
    maxWidth: "100%",
    height: "100%",
    aspectRatio: 63 / 88,
    borderRadius: 4,
    overflow: "hidden",
    backgroundColor: "#121115",
    justifyContent: "center",
  },
  image: fill,
  name: { fontFamily: fonts.bodyMedium, fontSize: 11, color: colors.text, textAlign: "center" },
  foil: {
    position: "absolute",
    right: 3,
    bottom: 3,
    paddingHorizontal: 4,
    paddingVertical: 1,
    borderRadius: 3,
    overflow: "hidden",
    backgroundColor: colors.accent,
    fontFamily: fonts.bodySemibold,
    fontSize: 9,
    color: colors.onAccent,
  },
  badges: { position: "absolute", left: 3, top: 3, gap: 2, alignItems: "flex-start" },
  badge: {
    paddingHorizontal: 4,
    paddingVertical: 1,
    borderRadius: 3,
    overflow: "hidden",
    backgroundColor: colors.ground,
    fontFamily: fonts.bodySemibold,
    fontSize: 9,
    color: colors.text,
  },
  rings: {
    position: "absolute",
    left: 22,
    top: 16,
    bottom: 18,
    justifyContent: "space-around",
    pointerEvents: "none",
  },
  ring: {
    width: 46,
    height: 16,
    borderRadius: 8,
    borderWidth: 4,
    borderColor: "#B9B6BE",
    borderLeftColor: "#8E8B93",
  },
  turns: { flexDirection: "row", alignItems: "center", justifyContent: "space-between", gap: 8 },
  where: { flex: 1, alignItems: "center", gap: 2 },
  page: { fontFamily: fonts.bodySemibold, fontSize: 14, color: colors.text },
});
