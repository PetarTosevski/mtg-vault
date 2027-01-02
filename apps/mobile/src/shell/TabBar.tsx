import type { Href } from "expo-router";
import { StyleSheet, Text, View } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { colors, fonts } from "../theme.ts";
import { BoxLink } from "./BoxLink.tsx";
import { Icon } from "./icons.tsx";

const TABS = [
  { href: "/", label: "Vault", icon: "vault" },
  { href: "/binders", label: "Binders", icon: "binders" },
  { href: "/add", label: "Add cards", icon: "add" },
  { href: "/build", label: "Build", icon: "build" },
  { href: "/me", label: "Me", icon: "me" },
] as const satisfies readonly { href: Href; label: string; icon: string }[];

/** Which tab a screen belongs to: a binder or box to Binders, a deck to Build. */
function tabOf(path: string): string {
  if (/^\/(binders?|box)(\/|$)/.test(path)) return "/binders";
  if (/^\/(build|deck)(\/|$)/.test(path)) return "/build";
  if (path === "/import" || path === "/scan") return "/add";
  if (/^\/(cards|wishlist|trade-pile|lent|for-sale)$/.test(path)) return "/";
  return path;
}

/** The phone's main navigation. The middle button adds cards; scanning starts from there. */
export function TabBar({ path }: { path: string }) {
  const { bottom } = useSafeAreaInsets();
  const current = tabOf(path);
  return (
    <View role="navigation" aria-label="Main" style={[styles.bar, { paddingBottom: bottom + 8 }]}>
      {TABS.map(({ href, label, icon }) => {
        const here = href === current;
        const middle = href === "/add";
        const color = middle ? colors.onAccent : here ? colors.accent : colors.muted;
        return (
          <BoxLink
            key={href}
            href={href}
            name={label}
            current={here}
            style={middle ? styles.middle : styles.tab}
          >
            <View style={styles.inner}>
              <Icon name={icon} color={color} size={middle ? 26 : 22} />
              {middle ? null : <Text style={[styles.label, { color }]}>{label}</Text>}
            </View>
          </BoxLink>
        );
      })}
    </View>
  );
}

const styles = StyleSheet.create({
  bar: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-around",
    paddingTop: 8,
    paddingHorizontal: 12,
    backgroundColor: colors.bar,
    borderTopWidth: 1,
    borderColor: colors.barBorder,
  },
  tab: { flex: 1, minHeight: 48 },
  inner: { flex: 1, minHeight: 44, alignItems: "center", justifyContent: "center", gap: 4 },
  middle: {
    marginHorizontal: 6,
    width: 60,
    height: 60,
    marginTop: -28,
    borderRadius: 30,
    backgroundColor: colors.accent,
    alignItems: "center",
    justifyContent: "center",
  },
  label: { fontFamily: fonts.body, fontSize: 11 },
});
