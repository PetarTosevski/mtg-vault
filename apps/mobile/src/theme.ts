/** Night Vault colours (design canvas, rule U1). */
export const colors = {
  ground: "#0E0F13",
  surface: "#181A21",
  /** The tab bar and sidebar. */
  bar: "#121318",
  barBorder: "#23252D",
  /** A chosen segment or sidebar row. */
  chosen: "#2A2D37",
  border: "#2C2F3A",
  text: "#EDEAE3",
  muted: "#A3A1A8",
  accent: "#E8B04B",
  onAccent: "#1A1206",
  danger: "#F08A73",
  /** Around a card in hand that can be paid for. */
  playable: "#5FC97A",
  /** Around what would be tapped for the card in hand. */
  tapping: "#7FC7FF",
} as const;

/**
 * Night Vault type (canvas "Mobile · Collection home"): Fraunces for headings
 * and figures, Inter for everything else. On native each weight is its own
 * family, so styles set the family and never `fontWeight`.
 */
export const fonts = {
  display: "Fraunces_600SemiBold",
  body: "Inter_400Regular",
  bodyMedium: "Inter_500Medium",
  bodySemibold: "Inter_600SemiBold",
} as const;

/** Card colours as small marks (canvas "Mobile · Collection home"), by their letter. */
export const manaColors: Readonly<Record<string, { fill: string; text: string }>> = {
  W: { fill: "#F4E9C4", text: "#2A2414" },
  U: { fill: "#2F6FC0", text: "#FFFFFF" },
  B: { fill: "#4A4150", text: "#EDEAE3" },
  R: { fill: "#C23E24", text: "#FFFFFF" },
  G: { fill: "#2A7D46", text: "#FFFFFF" },
  /** Several colours, and none. */
  M: { fill: "#C9A646", text: "#1A1206" },
  C: { fill: "#8D8C93", text: "#111014" },
};

/** From this window width on, the sidebar replaces the tab bar (canvas "Desktop · Collection"). */
export const WIDE = 900;

/** Dark grounds for the face, by the commander's first colour, as the canvas tints Azula's red. */
export const deckTints: Readonly<Record<string, string>> = {
  W: "#37321F",
  U: "#17273D",
  B: "#2A2430",
  R: "#3A1D18",
  G: "#182E21",
};
