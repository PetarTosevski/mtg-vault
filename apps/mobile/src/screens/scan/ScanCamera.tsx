import { useKeepAwake } from "expo-keep-awake";
import { useCallback, useState } from "react";
import { Linking, StyleSheet, View } from "react-native";
import { useCameraDevice, useCameraPermission } from "react-native-vision-camera";
import { Camera } from "react-native-vision-camera-ocr-plus";
import type { Text as ReadText } from "react-native-vision-camera-ocr-plus";
import { colors } from "../../theme.ts";
import { Button, Muted, Row } from "../places/ui.tsx";

/** Latin script, every tenth frame: about three readings a second. One object, so the reader is made once. */
const OPTIONS = { language: "latin", frameSkipThreshold: 10 } as const;

/**
 * The reader's camera passes what it does not know on to VisionCamera's view,
 * but its types leave the view's own props out: the style and the light go in
 * as a spread. A phone without a light is not told about one.
 */
const FILL = { style: StyleSheet.absoluteFill };
const LIT = { ...FILL, torchMode: "on" } as const;
const UNLIT = { ...FILL, torchMode: "off" } as const;

/** The lines of text in a reading, top of the picture first. */
function linesOf(read: ReadText): string[] {
  return read.blocks
    .flatMap((block) => block.lines)
    .sort((a, b) => a.lineFrame.y - b.lineFrame.y)
    .map((line) => line.lineText);
}

/** Keeps the phone's screen on while it is mounted: a pile is scanned without touching it. */
function KeepScreenOn() {
  // Android may have put the app away already, which lets the screen sleep by itself.
  useKeepAwake("scan", { suppressDeactivateWarnings: true });
  return null;
}

/**
 * The phone's back camera, reading text on the device (decision mtg-i1y.49:
 * VisionCamera with ML Kit). Hands every reading's lines to `onLines` while
 * `active`. Asks for the camera only when the user presses the button, and
 * says where to allow it once the phone no longer asks. The screen stays on
 * for as long as the camera is shown.
 */
export function ScanCamera(props: { active: boolean; onLines: (lines: string[]) => void }) {
  const { onLines } = props;
  const { hasPermission, canRequestPermission, requestPermission } = useCameraPermission();
  const device = useCameraDevice("back");
  const [light, setLight] = useState(false);
  const read = useCallback(
    (data: ReadText | string) => {
      if (typeof data !== "string") onLines(linesOf(data));
    },
    [onLines],
  );

  if (!hasPermission)
    return canRequestPermission ? (
      <View style={styles.ask}>
        <Muted>Scanning reads the card with the camera. Nothing it sees leaves the phone.</Muted>
        <Button label="Allow the camera" kind="primary" onPress={() => void requestPermission()} />
      </View>
    ) : (
      <View style={styles.ask}>
        <Muted>The camera is not allowed for this app. Allow it in the phone's settings.</Muted>
        <Button label="Open settings" onPress={() => void Linking.openSettings()} />
      </View>
    );
  if (!device) return <Muted>This phone has no back camera to scan with.</Muted>;
  return (
    <>
      <KeepScreenOn />
      <View style={styles.frame} accessibilityLabel="Camera" accessible>
        <Camera
          {...(!device.hasTorch ? FILL : light ? LIT : UNLIT)}
          device={device}
          isActive={props.active}
          mode="recognize"
          options={OPTIONS}
          callback={read}
        />
      </View>
      {device.hasTorch ? (
        <Row>
          <Button
            label={light ? "Light off" : "Light on"}
            name={light ? "Turn the light off" : "Turn the light on"}
            selected={light}
            onPress={() => setLight(!light)}
          />
        </Row>
      ) : null}
    </>
  );
}

const styles = StyleSheet.create({
  ask: { gap: 10, alignItems: "flex-start" },
  // A card's shape, so the whole card fits with its name at the top and its number at the bottom.
  frame: {
    width: "100%",
    aspectRatio: 63 / 88,
    borderRadius: 16,
    overflow: "hidden",
    backgroundColor: colors.surface,
    borderWidth: 1,
    borderColor: colors.border,
  },
});
