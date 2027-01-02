import { Link, useRouter } from "expo-router";
import { StyleSheet, useWindowDimensions } from "react-native";
import { canScan } from "../can-scan";
import { ScreenHeader } from "../shell/ScreenHeader.tsx";
import { WIDE, colors, fonts } from "../theme.ts";
import { CardSearch } from "./CardSearch.tsx";
import { FromTrade, Unfiled } from "./home/Unfiled.tsx";
import { ImportPanel } from "./import/ImportPanel.tsx";

/** Cards coming in: by search, by the camera on a phone, a whole list, or a preconstructed product; they go where the user chose, by default Unfiled, shown below. */
export function AddScreen() {
  const router = useRouter();
  const wide = useWindowDimensions().width >= WIDE;
  return (
    <>
      <ScreenHeader title="Add cards">
        {canScan() ? (
          <Link href="/scan" style={styles.link}>
            Scan cards
          </Link>
        ) : null}
        {/* The sidebar has it on a wide window. */}
        {wide ? null : (
          <Link href="/import" style={styles.link}>
            Import a list
          </Link>
        )}
      </ScreenHeader>
      <CardSearch />
      <ImportPanel preconsOnly onDeck={(id) => router.push(`/deck/${id}`)} />
      <Unfiled />
      <FromTrade />
    </>
  );
}

const styles = StyleSheet.create({
  link: {
    paddingVertical: 12,
    paddingHorizontal: 14,
    fontFamily: fonts.bodySemibold,
    fontSize: 14,
    color: colors.accent,
  },
});
