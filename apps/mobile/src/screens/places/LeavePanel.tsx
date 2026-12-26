import { isVaultError } from "@mtg/core";
import type { CopyState, Vault } from "@mtg/core";
import type { CardPrinting, Money } from "@mtg/protocol";
import { useState } from "react";
import type { ReactNode } from "react";
import { formatMoney, parseEuros } from "../../money.ts";
import { useVault } from "../../vault-context.tsx";
import { NEW_COPY } from "../../shell/session.tsx";
import { CardSearch } from "../CardSearch.tsx";
import { DestinationPicker } from "./DestinationPicker.tsx";
import { Button, ErrorText, Field, Heading, Muted, Panel, Row } from "./ui.tsx";

/** The ways a card leaves the collection, as the card panel offers them (decision mtg-i1y.80). */
export type WayOut = "mistake" | "sold" | "traded" | "lost";

export const WAYS_OUT: readonly { id: WayOut; label: string; name: (card: string) => string }[] = [
  { id: "mistake", label: "Added by mistake", name: (card) => `${card} was added by mistake` },
  { id: "sold", label: "Sold", name: (card) => `Sold ${card}` },
  { id: "traded", label: "Traded", name: (card) => `Traded ${card}` },
  { id: "lost", label: "Lost/damaged", name: (card) => `${card} is lost or damaged` },
];

/** What just left the collection, for the notice that offers Undo (mtg-i1y.80). */
export interface Removed {
  /** Tells one notice from the next. */
  key: string;
  /** What happened, as the notice says it: "Sol Ring sold for €12.50 to Marko." */
  text: string;
  undo: (vault: Vault) => Promise<unknown>;
}

/**
 * Asks before a card leaves the collection (mtg-i1y.80), with what each way
 * out records: nothing more for a mistake or a loss, an optional price in
 * euros and buyer for a sale, the cards received for a trade.
 */
export function LeavePanel(props: {
  copy: CopyState;
  name: string;
  way: WayOut;
  onBack: () => void;
  onLeft: (removed: Removed) => void;
}) {
  const { copy, name, onBack } = props;
  const { run } = useVault();
  const [error, setError] = useState<string | null>(null);
  const pocketNote = copy.location.kind === "binder" ? " Its pocket stays empty." : "";

  async function record(work: (vault: Vault) => Promise<Removed>) {
    setError(null);
    try {
      props.onLeft(await run(work));
    } catch (e) {
      if (isVaultError(e)) setError(e.message);
      else throw e;
    }
  }

  const undoRemoval = (vault: Vault) => vault.undoRemoval(copy.id);
  const back = <Button label="Back" onPress={onBack} />;

  switch (props.way) {
    case "mistake":
      return (
        <Panel>
          <Heading>{`Take ${name} out?`}</Heading>
          <Muted>
            {`For a card added by mistake: it leaves the collection and never counts as sold or lost.${pocketNote}`}
          </Muted>
          <Row>
            <Button
              label="Take out"
              name={`Take out ${name}`}
              kind="danger"
              onPress={() =>
                void record(async (vault) => {
                  await vault.removeCopy(copy.id, { kind: "mistake" });
                  return {
                    key: `${copy.id}:mistake`,
                    text: `${name} taken out (added by mistake).`,
                    undo: undoRemoval,
                  };
                })
              }
            />
            {back}
          </Row>
          <ErrorText>{error}</ErrorText>
        </Panel>
      );
    case "lost":
      return (
        <Panel>
          <Heading>{`${name} lost or damaged?`}</Heading>
          <Muted>{`It leaves the collection.${pocketNote}`}</Muted>
          <Row>
            <Button
              label="Record as lost or damaged"
              kind="danger"
              onPress={() =>
                void record(async (vault) => {
                  await vault.removeCopy(copy.id, { kind: "lost-or-damaged" });
                  return {
                    key: `${copy.id}:lost`,
                    text: `${name} recorded as lost or damaged.`,
                    undo: undoRemoval,
                  };
                })
              }
            />
            {back}
          </Row>
          <ErrorText>{error}</ErrorText>
        </Panel>
      );
    case "sold":
      return (
        <SoldForm
          name={name}
          asking={copy.marks.forSale?.price ?? null}
          pocketNote={pocketNote}
          error={error}
          back={back}
          onError={setError}
        >
          {(price, buyer) =>
            void record(async (vault) => {
              await vault.removeCopy(copy.id, { kind: "sold", price, buyer });
              const forWhat = price ? ` for ${formatMoney(price)}` : "";
              const toWhom = buyer ? ` to ${buyer}` : "";
              return {
                key: `${copy.id}:sold`,
                text: `${name} sold${forWhat}${toWhom}.`,
                undo: undoRemoval,
              };
            })
          }
        </SoldForm>
      );
    case "traded":
      return (
        <TradeForm name={name} pocketNote={pocketNote} error={error} back={back}>
          {(received) =>
            void record(async (vault) => {
              const trade = await vault.trade(
                [copy.id],
                received.map((printing) => ({ printingId: printing.id, attributes: NEW_COPY })),
                vault.destinationFor("trade"),
              );
              return {
                key: trade,
                text: `${name} traded for ${received.map((p) => p.name).join(", ")}.`,
                undo: (v) => v.undoTrade(trade),
              };
            })
          }
        </TradeForm>
      );
  }
}

function SoldForm(props: {
  name: string;
  /** The asking price, if it was for sale (tracer C2): what it fetched, unless changed. */
  asking: Money | null;
  pocketNote: string;
  error: string | null;
  back: ReactNode;
  onError: (error: string) => void;
  children: (price: Money | null, buyer: string | null) => void;
}) {
  const [price, setPrice] = useState(props.asking ? formatMoney(props.asking) : "");
  const [buyer, setBuyer] = useState("");
  function submit() {
    const amount = parseEuros(price);
    if (amount === undefined) return props.onError("Type the price as a sum in euros, like 12.50.");
    props.children(amount, buyer.trim() === "" ? null : buyer.trim().slice(0, 80));
  }
  return (
    <Panel>
      <Heading>{`Sold ${props.name}?`}</Heading>
      <Muted>{`It leaves the collection. Price and buyer are optional.${props.pocketNote}`}</Muted>
      <Field label="Price in euros (optional)" value={price} onChange={setPrice} />
      <Field label="Buyer (optional)" value={buyer} onChange={setBuyer} />
      <Row>
        <Button
          label="Record sale"
          name={`Record sale of ${props.name}`}
          kind="danger"
          onPress={submit}
        />
        {props.back}
      </Row>
      <ErrorText>{props.error}</ErrorText>
    </Panel>
  );
}

function TradeForm(props: {
  name: string;
  pocketNote: string;
  error: string | null;
  back: ReactNode;
  children: (received: readonly CardPrinting[]) => void;
}) {
  const [received, setReceived] = useState<readonly CardPrinting[]>([]);
  const edition = (p: CardPrinting) => `${p.set.toUpperCase()} ${p.collectorNumber}`;
  return (
    <Panel>
      <Heading>{`Trade ${props.name}`}</Heading>
      <Muted>{`Add the cards you got for it.${props.pocketNote}`}</Muted>
      <DestinationPicker intake="trade" />
      <CardSearch
        label="Search cards you got"
        into={{ name: "the trade", pick: (printing) => setReceived((r) => [...r, printing]) }}
      />
      {received.length === 0 ? (
        <Muted>No cards added yet.</Muted>
      ) : (
        received.map((printing, index) => (
          <Row key={`${printing.id}:${index}`}>
            <Muted>{`${printing.name} (${edition(printing)})`}</Muted>
            <Button
              label="Remove"
              name={`Remove ${printing.name} (${edition(printing)}) from the trade`}
              onPress={() => setReceived((r) => r.filter((_, i) => i !== index))}
            />
          </Row>
        ))
      )}
      <Row>
        <Button
          label="Record trade"
          name={`Record trade of ${props.name}`}
          kind="danger"
          disabled={received.length === 0}
          onPress={() => props.children(received)}
        />
        {props.back}
      </Row>
      <ErrorText>{props.error}</ErrorText>
    </Panel>
  );
}
