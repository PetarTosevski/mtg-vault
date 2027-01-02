import { Link } from "expo-router";
import type { Href } from "expo-router";
import type { ReactNode } from "react";
import { Pressable, StyleSheet } from "react-native";
import type { StyleProp, ViewStyle } from "react-native";

/**
 * A link that holds boxes (an icon, a row, a card) instead of words. A plain
 * link is text, and a phone lays a box inside text out of place (the middle
 * tab's plus sat beside its circle): this one hands its address to a
 * pressable box, which lays its children out like any other view.
 */
export function BoxLink(props: {
  href: Href;
  /** What a screen reader calls it. */
  name: string;
  /** Whether it leads to the screen that is showing. */
  current?: boolean;
  style?: StyleProp<ViewStyle>;
  children: ReactNode;
}) {
  return (
    <Link href={props.href} asChild>
      <Pressable
        role="link"
        aria-label={props.name}
        aria-current={props.current ? "page" : undefined}
        // The link passes the box on through a slot, which takes one style, not a list.
        style={StyleSheet.flatten(props.style)}
      >
        {props.children}
      </Pressable>
    </Link>
  );
}
