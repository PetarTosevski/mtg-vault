import { Link } from "expo-router";
import type { Href } from "expo-router";
import type { ReactNode } from "react";
import { ScrollView, StyleSheet, Text, View } from "react-native";
import { colors, fonts } from "../theme.ts";
import { useVault } from "../vault-context.tsx";
import { usePlaces } from "../screens/home/use-places.ts";
import { Icon } from "./icons.tsx";

/** The wide window's navigation (canvas "Desktop · Collection"): the vault, and every deck, binder and box. */
export function Sidebar({ path }: { path: string }) {
  const { vault } = useVault();
  const { decks, binders, boxes } = usePlaces();
  return (
    <ScrollView style={styles.bar} contentContainerStyle={styles.content}>
      <View style={styles.brand}>
        <View style={styles.mark}>
          <Text aria-hidden style={styles.markText}>
            V
          </Text>
        </View>
        <Text style={styles.name}>Vault</Text>
      </View>
      <View role="navigation" aria-label="Main" style={styles.group}>
        <Item href="/" label="Vault" count={String(vault.copies().length)} path={path} />
        <Item href="/add" label="Add cards" path={path} />
        <Item href="/wishlist" label="Wishlist" count={String(vault.wishes().length)} path={path} />
        <Item
          href="/trade-pile"
          label="Trade pile"
          count={String(vault.tradePile().length)}
          path={path}
        />
        <Item href="/lent" label="Lent" count={String(vault.lentOut().length)} path={path} />
        <Item
          href="/for-sale"
          label="For sale"
          count={String(vault.forSale().length)}
          path={path}
        />
        <Item href="/import" label="Import a list" path={path} />
        <Item href="/me" label="Me" path={path} />
      </View>
      <Group title="Decks" add={{ href: "/new/deck", name: "New deck" }}>
        {decks.map(({ id, name, count }) => (
          <Item
            key={id}
            href={`/deck/${id}`}
            label={name}
            name={`Open deck ${name}`}
            count={count}
            path={path}
          />
        ))}
      </Group>
      <Group title="Binders" add={{ href: "/new/place", name: "New binder or box" }}>
        {binders.map(({ id, name, count }) => (
          <Item
            key={id}
            href={`/binder/${id}`}
            label={name}
            name={`Open binder ${name}`}
            count={count}
            path={path}
          />
        ))}
      </Group>
      <Group title="Bulk" add={{ href: "/new/place?kind=box", name: "New box" }}>
        {boxes.map(({ id, name, count }) => (
          <Item
            key={id}
            href={`/box/${id}`}
            label={name}
            name={`Open box ${name}`}
            count={count}
            path={path}
          />
        ))}
      </Group>
    </ScrollView>
  );
}

function Group(props: { title: string; add: { href: Href; name: string }; children: ReactNode }) {
  return (
    <View role="group" aria-label={props.title} style={styles.group}>
      <View style={styles.groupHead}>
        <Text style={styles.title}>{props.title}</Text>
        <Link href={props.add.href} aria-label={props.add.name} style={styles.plus}>
          <View style={styles.plusInner}>
            <Icon name="add" color={colors.muted} size={16} />
          </View>
        </Link>
      </View>
      {props.children}
    </View>
  );
}

function Item(props: { href: Href; label: string; name?: string; count?: string; path: string }) {
  const here = props.href === props.path;
  return (
    <Link
      href={props.href}
      aria-label={props.name ?? props.label}
      aria-current={here ? "page" : undefined}
      style={[styles.item, here && styles.here]}
    >
      <View style={styles.itemInner}>
        <Text numberOfLines={1} style={[styles.itemText, here && styles.hereText]}>
          {props.label}
        </Text>
        {props.count === undefined ? null : <Text style={styles.count}>{props.count}</Text>}
      </View>
    </Link>
  );
}

const styles = StyleSheet.create({
  bar: {
    width: 260,
    flexGrow: 0,
    flexShrink: 0,
    backgroundColor: colors.bar,
    borderRightWidth: 1,
    borderColor: colors.barBorder,
  },
  content: { paddingVertical: 24, paddingHorizontal: 16, gap: 24 },
  brand: { flexDirection: "row", alignItems: "center", gap: 10, paddingHorizontal: 8 },
  mark: {
    width: 32,
    height: 32,
    borderRadius: 9,
    backgroundColor: colors.accent,
    alignItems: "center",
    justifyContent: "center",
  },
  markText: { fontFamily: fonts.display, fontSize: 18, color: colors.onAccent },
  name: { fontFamily: fonts.display, fontSize: 22, color: colors.text },
  group: { gap: 2 },
  groupHead: {
    paddingLeft: 10,
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
  },
  title: {
    fontFamily: fonts.body,
    fontSize: 11,
    letterSpacing: 1.1,
    textTransform: "uppercase",
    color: colors.muted,
  },
  plus: { width: 44, height: 44 },
  plusInner: { width: 44, height: 44, alignItems: "center", justifyContent: "center" },
  // Links are inline text on the web: a flex box lets the row fill them.
  item: { display: "flex", borderRadius: 10, minHeight: 44 },
  itemInner: {
    flex: 1,
    minHeight: 44,
    paddingHorizontal: 10,
    flexDirection: "row",
    alignItems: "center",
    gap: 10,
  },
  here: { backgroundColor: colors.chosen },
  itemText: { flex: 1, fontFamily: fonts.body, fontSize: 14, color: colors.text },
  hereText: { fontFamily: fonts.bodySemibold },
  count: { fontFamily: fonts.body, fontSize: 12, color: colors.muted },
});
