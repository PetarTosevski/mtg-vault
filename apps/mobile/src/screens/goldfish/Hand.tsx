import { useEffect, useState } from "react";
import type { ReactNode } from "react";
import { Animated, StyleSheet, View } from "react-native";
import { useReducedMotion } from "../../use-reduced-motion.ts";
import { TURNS_AT, fanPlace } from "./fan.ts";
import { CARD } from "./layout.ts";
import type { TableSizes } from "./layout.ts";

/** The hand, held as a fan that hangs below the screen's edge; the picked card rises out of it, straight and large. */
export function Hand(props: {
  cards: readonly string[];
  raised: string | null;
  sizes: TableSizes;
  card: (ref: string) => ReactNode;
}) {
  const { cards, raised, sizes } = props;
  return (
    <View style={{ width: sizes.handRoom, height: sizes.handShown }}>
      {cards.map((ref, at) => (
        <Held key={ref} at={at} count={cards.length} up={ref === raised} sizes={sizes}>
          {props.card(ref)}
        </Held>
      ))}
    </View>
  );
}

function Held(props: {
  at: number;
  count: number;
  up: boolean;
  sizes: TableSizes;
  children: ReactNode;
}) {
  const { at, count, up, sizes } = props;
  const { hand, handRoom, handShown, raised } = sizes;
  const still = useReducedMotion();
  const [lift] = useState(() => new Animated.Value(0));
  useEffect(() => {
    if (still) {
      lift.setValue(up ? 1 : 0);
      return;
    }
    const moving = Animated.timing(lift, {
      toValue: up ? 1 : 0,
      duration: 140,
      useNativeDriver: false,
    });
    moving.start();
    return () => moving.stop();
  }, [lift, still, up]);

  const { left, top, degrees } = fanPlace(at, count, hand, handRoom);
  const height = hand * CARD;
  const scale = raised / hand;
  // It turns and grows around a point below it, as a card held in a hand does.
  const grown = height * (TURNS_AT - 1) * (scale - 1);
  const middle = Math.max(raised / 2, Math.min(handRoom - raised / 2, left + hand / 2));
  const between = (from: number, to: number) =>
    lift.interpolate({ inputRange: [0, 1], outputRange: [from, to] });
  return (
    <Animated.View
      style={[
        styles.held,
        {
          left,
          width: hand,
          zIndex: up ? 30 : at + 1,
          transform: [
            { translateX: between(0, middle - left - hand / 2) },
            { translateY: between(top, handShown - height + grown) },
            {
              rotate: lift.interpolate({
                inputRange: [0, 1],
                outputRange: [`${degrees}deg`, "0deg"],
              }),
            },
            { scale: between(1, scale) },
          ],
        },
      ]}
    >
      {props.children}
    </Animated.View>
  );
}

const styles = StyleSheet.create({
  held: { position: "absolute", top: 0, transformOrigin: `50% ${TURNS_AT * 100}%` },
});
