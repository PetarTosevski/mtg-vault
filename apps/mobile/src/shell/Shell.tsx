import { Slot, usePathname } from "expo-router";
import { useEffect, useRef } from "react";
import { ScrollView, StyleSheet, View, useWindowDimensions } from "react-native";
import type { ScrollViewInstance } from "react-native";
import { SafeAreaView } from "react-native-safe-area-context";
import { CardPanel } from "../screens/places/CardPanel.tsx";
import { Button, Row } from "../screens/places/ui.tsx";
import { YourCopies } from "../screens/places/YourCopies.tsx";
import { Orientation } from "../orientation";
import { RefusedNotice } from "../screens/RefusedNotice.tsx";
import { UndoNotice } from "../screens/UndoNotice.tsx";
import { WIDE, colors } from "../theme.ts";
import { SessionProvider, useSession } from "./session.tsx";
import { Sidebar } from "./Sidebar.tsx";
import { TabBar } from "./TabBar.tsx";

/**
 * The app around its screens (tracer D1, canvas "Mobile · Collection home" and
 * "Desktop · Collection"): a tab bar on phones, a sidebar on wide windows,
 * notices above whichever screen shows, and the open card: beside the screen
 * when there is room, in its place when there is not.
 */
export function Shell() {
  return (
    <SessionProvider>
      <Frame />
    </SessionProvider>
  );
}

function Frame() {
  const wide = useWindowDimensions().width >= WIDE;
  const path = usePathname();
  // The goldfish table has the whole screen, and a phone lies on its side for it (decision mtg-i1y.124).
  const table = /^\/deck\/[^/]+\/goldfish$/.test(path);
  const { opened, setOpened, removed, setRemoved, nameOf } = useSession();
  const scroll = useRef<ScrollViewInstance>(null);

  // A new screen starts at its top, without the card of the last one.
  useEffect(() => {
    scroll.current?.scrollTo({ y: 0, animated: false });
    setOpened(null);
  }, [path, setOpened]);

  const card = opened ? (
    <CardPanel
      key={opened.id}
      copy={opened}
      nameOf={nameOf}
      onDone={() => setOpened(null)}
      onRemoved={setRemoved}
    />
  ) : null;
  const covered = card !== null && !wide;
  return (
    <SafeAreaView
      style={styles.app}
      edges={table ? ["top", "left", "right", "bottom"] : ["top", "left", "right"]}
    >
      <Orientation sideways={table} />
      {wide && !table ? <Sidebar path={path} /> : null}
      <View style={styles.main}>
        {removed ? (
          <View style={styles.notices}>
            <UndoNotice key={removed.key} removed={removed} onClose={() => setRemoved(null)} />
          </View>
        ) : null}
        <RefusedNotice style={styles.notices} />
        <View style={styles.columns}>
          {table ? (
            <View style={styles.screen}>
              <Slot />
            </View>
          ) : (
            <ScrollView
              ref={scroll}
              style={[styles.screen, covered && styles.gone]}
              contentContainerStyle={[styles.content, wide && styles.wideContent]}
              keyboardShouldPersistTaps="handled"
            >
              <Slot />
            </ScrollView>
          )}
          {card ? (
            <ScrollView
              style={wide ? styles.beside : styles.screen}
              contentContainerStyle={styles.content}
              keyboardShouldPersistTaps="handled"
            >
              {wide ? null : (
                <Row>
                  <Button label="Back" name="Back from the card" onPress={() => setOpened(null)} />
                </Row>
              )}
              {card}
              {opened ? <YourCopies copy={opened} onOpen={setOpened} /> : null}
            </ScrollView>
          ) : null}
        </View>
        {/* A deck has the screen to itself (canvas "Mobile · Deck builder"). */}
        {wide || path.startsWith("/deck/") ? null : <TabBar path={path} />}
      </View>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  app: { flex: 1, flexDirection: "row", backgroundColor: colors.ground },
  main: { flex: 1, minWidth: 0 },
  notices: { marginHorizontal: 16, marginTop: 12 },
  columns: { flex: 1, flexDirection: "row" },
  screen: { flex: 1 },
  gone: { display: "none" },
  content: { padding: 16, paddingBottom: 48, gap: 16 },
  wideContent: { paddingHorizontal: 28, maxWidth: 1100 },
  beside: { width: 380, flexGrow: 0, flexShrink: 0 },
});
