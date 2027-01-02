import { StyleSheet } from "react-native";
import { Screen, ScreenContainer } from "react-native-screens";

/**
 * Turns the phone's screen sideways while a screen asks for it, with the
 * system's bars out of the way, and upright again after (decision mtg-i1y.124).
 * An empty native screen carries the wish: react-native-screens hands it to
 * Android, over what the app's manifest says, so no new build is needed.
 */
export function Orientation({ sideways }: { sideways: boolean }) {
  return (
    <ScreenContainer style={styles.nowhere} pointerEvents="none">
      <Screen
        activityState={2}
        screenOrientation={sideways ? "landscape" : "portrait_up"}
        statusBarHidden={sideways}
        navigationBarHidden={sideways}
        style={styles.nowhere}
      />
    </ScreenContainer>
  );
}

const styles = StyleSheet.create({
  nowhere: { position: "absolute", left: 0, top: 0, width: 1, height: 1 },
});
