import { Muted } from "../places/ui.tsx";

/** The web build has no scanner (decision mtg-i1y.49: scanning is phone only). */
export function ScanCamera() {
  return <Muted>Scanning works in the phone app. Here, add cards by search or import.</Muted>;
}
