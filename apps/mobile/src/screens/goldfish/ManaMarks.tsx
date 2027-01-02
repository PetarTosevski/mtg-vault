import { StyleSheet, Text, View } from "react-native";
import { fonts, manaColors } from "../../theme.ts";

const NO_COLOUR = { fill: "#8D8C93", text: "#111014" };
const NAMES: Readonly<Record<string, string>> = {
  W: "white",
  U: "blue",
  B: "black",
  R: "red",
  G: "green",
  C: "colourless",
};

/** "RR" as "2 red", for a screen reader and a button's name. */
export function manaInWords(letters: string): string {
  const counts = new Map<string, number>();
  for (const letter of letters) counts.set(letter, (counts.get(letter) ?? 0) + 1);
  return [...counts].map(([letter, count]) => `${count} ${NAMES[letter] ?? letter}`).join(" and ");
}

/** The symbols of "{2}{R}", or the letters of "RR", to draw. */
const symbolsIn = (cost: string): string[] =>
  cost.includes("{")
    ? [...cost.matchAll(/\{([^{}]+)\}/g)].map(([, symbol = ""]) => symbol)
    : [...cost];

/** Mana as small round marks. Decorative: what stands around it says the same in words. */
export function ManaMarks({ cost, size = 18 }: { cost: string; size?: number }) {
  return (
    <View aria-hidden style={styles.marks}>
      {symbolsIn(cost).map((symbol, at) => {
        const look = manaColors[symbol.split("/").find((part) => part in manaColors) ?? ""];
        const { fill, text } = look ?? NO_COLOUR;
        return (
          <View
            // A cost's symbols never move.
            key={at}
            style={[
              styles.mark,
              { minWidth: size, height: size, borderRadius: size / 2, backgroundColor: fill },
            ]}
          >
            <Text style={[styles.letter, { color: text, fontSize: size * 0.62 }]}>{symbol}</Text>
          </View>
        );
      })}
    </View>
  );
}

const styles = StyleSheet.create({
  marks: { flexDirection: "row", gap: 2, alignItems: "center" },
  mark: { alignItems: "center", justifyContent: "center", paddingHorizontal: 2 },
  letter: { fontFamily: fonts.bodySemibold },
});
