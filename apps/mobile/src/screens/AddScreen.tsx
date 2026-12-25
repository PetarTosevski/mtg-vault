import { Link } from "expo-router";
import { StyleSheet, useWindowDimensions } from "react-native";
import { ScreenHeader } from "../shell/ScreenHeader.tsx";
import { WIDE, colors, fonts } from "../theme.ts";
import { CardSearch } from "./CardSearch.tsx";
import { FromTrade, Unfiled } from "./home/Unfiled.tsx";

/** Cards coming in: by search, or a whole list; they land in Unfiled, shown below. */
export function AddScreen() {
  const wide = useWindowDimensions().width >= WIDE;
  return (
    <>
      <ScreenHeader title="Add cards" detail="New cards go to Unfiled.">
        {/* The sidebar has it on a wide window. */}
        {wide ? null : (
          <Link href="/import" style={styles.link}>
            Import a list
          </Link>
        )}
      </ScreenHeader>
      <CardSearch />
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
