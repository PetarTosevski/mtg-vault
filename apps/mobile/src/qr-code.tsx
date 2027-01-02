import qrcode from "qrcode-generator";
import { useMemo } from "react";
import { StyleSheet, View } from "react-native";

/** Each row of a QR code as runs of dark modules: where a run starts and how long it is. */
export function qrRows(text: string): { size: number; rows: { at: number; length: number }[][] } {
  // Type 0 picks the smallest code that holds the text; M survives a smudge or a glare.
  const code = qrcode(0, "M");
  code.addData(text);
  code.make();
  const size = code.getModuleCount();
  const rows = Array.from({ length: size }, (_, row) => {
    const runs: { at: number; length: number }[] = [];
    for (let column = 0; column < size; column++) {
      if (!code.isDark(row, column)) continue;
      const last = runs.at(-1);
      if (last && last.at + last.length === column) last.length += 1;
      else runs.push({ at: column, length: 1 });
    }
    return runs;
  });
  return { size, rows };
}

/** The quiet margin a scanner needs around the code, in modules. */
const MARGIN = 4;

/**
 * A QR code of `text`, drawn with plain views so it needs no image or drawing
 * library: black on white whatever the app's colours, as scanners expect.
 * `name` says what scanning it opens.
 */
export function QrCode({
  text,
  name,
  width = 160,
}: {
  text: string;
  name: string;
  width?: number;
}) {
  const { size, rows } = useMemo(() => qrRows(text), [text]);
  // Whole pixels per module: a fraction would blur the edges between them.
  const module = Math.max(1, Math.floor(width / (size + 2 * MARGIN)));
  return (
    <View
      accessible
      role="img"
      aria-label={name}
      style={[styles.code, { padding: module * MARGIN, width: module * (size + 2 * MARGIN) }]}
    >
      {rows.map((runs, row) => (
        <View key={row} style={{ height: module, width: module * size }}>
          {runs.map(({ at, length }) => (
            <View
              key={at}
              style={[styles.dark, { left: at * module, width: length * module, height: module }]}
            />
          ))}
        </View>
      ))}
    </View>
  );
}

const styles = StyleSheet.create({
  code: { backgroundColor: "#FFFFFF", borderRadius: 6 },
  dark: { position: "absolute", top: 0, backgroundColor: "#000000" },
});
