/** Night Vault colours (design canvas, rule U1). */
export const colors = {
  ground: "#0E0F13",
  surface: "#181A21",
  border: "#2C2F3A",
  text: "#EDEAE3",
  muted: "#A3A1A8",
  accent: "#E8B04B",
  onAccent: "#1A1206",
  danger: "#F08A73",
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
