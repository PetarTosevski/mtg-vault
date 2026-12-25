import { StyleSheet, View } from "react-native";
import type { ViewStyle } from "react-native";

/*
 * The canvas's line icons, drawn with plain views: an SVG library would be a
 * new dependency for a handful of shapes. Always decorative; the control
 * around one has the name.
 */

type IconName = "vault" | "binders" | "add" | "build" | "me" | "back";

export function Icon({ name, color, size = 22 }: { name: IconName; color: string; size?: number }) {
  const unit = size / 24;
  return (
    <View aria-hidden style={{ width: size, height: size }}>
      {SHAPES[name].map((shape, n) => (
        <View
          // The shapes of an icon never change or move.
          key={n}
          style={[
            styles.shape,
            { borderColor: color },
            shape.solid && { backgroundColor: color, borderWidth: 0 },
            scaled(shape, unit),
          ]}
        />
      ))}
    </View>
  );
}

/** A rectangle on the canvas's 24×24 grid. */
interface Shape {
  readonly at: readonly [left: number, top: number, width: number, height: number];
  readonly radius?: number;
  readonly solid?: true;
  readonly extra?: ViewStyle;
}

const scaled = ({ at: [left, top, width, height], radius = 0, extra }: Shape, unit: number) => ({
  left: left * unit,
  top: top * unit,
  width: width * unit,
  height: height * unit,
  borderRadius: radius * unit,
  ...extra,
});

const square = (left: number, top: number): Shape => ({ at: [left, top, 8, 8], radius: 1.5 });
const SHAPES: Readonly<Record<IconName, readonly Shape[]>> = {
  vault: [
    { at: [8, 6, 13, 16], radius: 2.5 },
    { at: [3, 2, 13, 16], radius: 2.5 },
  ],
  binders: [square(2, 2), square(14, 2), square(2, 14), square(14, 14)],
  add: [
    { at: [10.9, 4, 2.2, 16], radius: 1, solid: true },
    { at: [4, 10.9, 16, 2.2], radius: 1, solid: true },
  ],
  build: [
    { at: [5, 3, 14, 18], radius: 2.5 },
    { at: [9, 8, 6, 2], solid: true },
    { at: [9, 13, 6, 2], solid: true },
  ],
  me: [
    { at: [7.5, 2, 9, 9], radius: 5 },
    {
      at: [3, 14, 18, 8],
      extra: { borderTopLeftRadius: 9, borderTopRightRadius: 9, borderBottomWidth: 0 },
    },
  ],
  back: [
    {
      at: [9, 7, 10, 10],
      extra: { borderTopWidth: 0, borderRightWidth: 0, transform: [{ rotate: "45deg" }] },
    },
  ],
};

const styles = StyleSheet.create({ shape: { position: "absolute", borderWidth: 2 } });
