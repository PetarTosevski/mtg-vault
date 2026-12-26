import { slotsOf } from "@mtg/core";
import type { DeckSign, DeckState, FilledLine, Vault } from "@mtg/core";
import type { CardPrinting, DeckPart } from "@mtg/protocol";
import { useState } from "react";
import { StyleSheet, Text } from "react-native";
import { colors, fonts } from "../../theme.ts";
import { CardSearch } from "../CardSearch.tsx";
import { Button, Muted, Row } from "../places/ui.tsx";
import { CardRow } from "./CardRow.tsx";
import { sideOf, slotName } from "./formats.ts";
import { Signs } from "./signs.tsx";

/*
 * Proxies in a deck (tracer C3, decisions mtg-i1y.43, .88): stand-ins that
 * count as cards of the deck, with a warning that says how many there are, and
 * are never cards the user owns.
 */

type Attempt = (work: (v: Vault) => Promise<void>) => Promise<void>;

/** A proxy's key among the deck's signs (a real copy's is its id). */
export const proxyKey = (line: Pick<FilledLine, "part" | "oracleId">, n: number) =>
  `proxy:${line.part}:${line.oracleId}:${n}`;

/** "▲ Warning: 3 proxies"; nothing without any. */
export function ProxyWarning({ count }: { count: number }) {
  if (count === 0) return null;
  return (
    <Text style={styles.sign}>{`▲ Warning: ${count} ${count === 1 ? "proxy" : "proxies"}`}</Text>
  );
}

/** A card of the deck a proxy stands in for, and a way to take it out. */
export function ProxyCard(props: {
  deck: DeckState;
  line: FilledLine;
  printing: CardPrinting | undefined;
  signs: readonly DeckSign[];
  attempt: Attempt;
}) {
  const { deck, line, printing } = props;
  const name = printing?.name ?? "…";
  const part = line.part === "commander" || line.part === "signature" ? line.part : null;
  return (
    <CardRow id={printing?.id} name={name} count={line.proxied}>
      <Text style={styles.sign}>{`▲ Proxy${part ? `, ${slotName(deck.format, part)}` : ""}`}</Text>
      <Signs signs={props.signs} format={deck.format} />
      <Button
        label="Remove proxy"
        name={`Remove a proxy of ${name} from ${deck.name}`}
        onPress={() => void props.attempt((v) => v.removeProxy(deck.id, line.oracleId, line.part))}
      />
    </CardRow>
  );
}

/** Puts proxies in a built deck: any card, owned or not, in the part chosen. */
export function AddProxy({ deck, attempt }: { deck: DeckState; attempt: Attempt }) {
  const [open, setOpen] = useState(false);
  const [chosen, setPart] = useState<DeckPart>("main");
  const parts: { part: DeckPart; label: string }[] = [
    { part: "main", label: "Deck" },
    ...slotsOf(deck.format).map((part) => ({ part, label: slotName(deck.format, part) })),
    { part: "side", label: sideOf(deck.format).title },
  ];
  // The format may have changed since, and lack the slot.
  const part = parts.some((one) => one.part === chosen) ? chosen : "main";
  return (
    <>
      <Row>
        <Button
          label={open ? "Close proxies" : "Add a proxy"}
          name={open ? "Done adding proxies" : `Add a proxy to ${deck.name}`}
          expanded={open}
          onPress={() => setOpen(!open)}
        />
      </Row>
      {open ? (
        <>
          <Muted>Proxies count, but aren't cards you own.</Muted>
          <Row>
            {parts.map((one) => (
              <Button
                key={one.part}
                label={one.label}
                name={`Proxy for: ${one.label}`}
                selected={one.part === part}
                onPress={() => setPart(one.part)}
              />
            ))}
          </Row>
          <CardSearch
            label={`Search all cards for a proxy in ${deck.name}`}
            into={{
              name: `${deck.name} as a proxy`,
              pick: ({ oracleId }) => void attempt((v) => v.addProxy(deck.id, oracleId, part)),
            }}
          />
        </>
      ) : null}
    </>
  );
}

const styles = StyleSheet.create({
  sign: { fontFamily: fonts.bodyMedium, fontSize: 12, color: colors.accent },
});
