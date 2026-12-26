import { isVaultError } from "@mtg/core";
import type { CopyState } from "@mtg/core";
import type { CopyMarks as MarksOfCopy } from "@mtg/protocol";
import { ShortText } from "@mtg/protocol";
import { useState } from "react";
import { formatMoney, parseEuros } from "../../money.ts";
import { useVault } from "../../vault-context.tsx";
import { describeMarks } from "./marks.tsx";
import { Button, ErrorText, Field, Muted, Row } from "./ui.tsx";

/** Free text as an event keeps it: trimmed, cut to its limit, null when blank. */
const shortText = (text: string) => {
  const plain = text
    .trim()
    .slice(0, ShortText.maxLength ?? undefined)
    .trim();
  return plain === "" ? null : plain;
};

/**
 * Lent, for sale and for trade (tracer C2, decisions mtg-i1y.43, .59, .88): the
 * card stays in its place with a badge. "Returned" ends a loan; selling is
 * recorded under "Leave the collection", which offers the asking price.
 */
export function CopyMarks({ copy, name }: { copy: CopyState; name: string }) {
  const { vault, run } = useVault();
  const [form, setForm] = useState<"lent" | "sale" | null>(null);
  const [who, setWho] = useState("");
  const [price, setPrice] = useState("");
  const [where, setWhere] = useState("");
  const [error, setError] = useState<string | null>(null);
  const { lent, forSale, forTrade } = copy.marks;
  const place = copy.location;
  const tradeBinder =
    place.kind === "binder" &&
    vault.binders().find((binder) => binder.id === place.binderId)?.forTrade;

  async function mark(marks: Partial<MarksOfCopy>) {
    setError(null);
    try {
      await run((v) => v.markCopy(copy.id, marks));
      setForm(null);
    } catch (e) {
      if (isVaultError(e)) setError(e.message);
      else throw e;
    }
  }

  function openSale() {
    setError(null);
    setPrice(forSale?.price ? formatMoney(forSale.price) : "");
    setWhere(forSale?.where ?? "");
    setForm(form === "sale" ? null : "sale");
  }

  function openLent() {
    setError(null);
    setWho("");
    setForm(form === "lent" ? null : "lent");
  }

  function putForSale() {
    const amount = parseEuros(price);
    if (amount === undefined) return setError("Type the price as a sum in euros, like 12.50.");
    void mark({ forSale: { price: amount, where: shortText(where) } });
  }

  return (
    <>
      <Muted>Lent, for sale, for trade</Muted>
      {describeMarks(copy).map((line) => (
        <Muted key={line}>{line}</Muted>
      ))}
      {tradeBinder ? <Muted>For trade: it is in a trade binder.</Muted> : null}
      <Row>
        {lent ? (
          <Button
            label="Returned"
            name={`${name} was returned`}
            onPress={() => void mark({ lent: null })}
          />
        ) : (
          <Button
            label="Lend"
            name={`Lend ${name}`}
            expanded={form === "lent"}
            onPress={openLent}
          />
        )}
        <Button
          label={forSale ? "Change the listing" : "For sale"}
          name={forSale ? `Change the listing of ${name}` : `Put ${name} up for sale`}
          expanded={form === "sale"}
          onPress={openSale}
        />
        {forSale ? (
          <Button
            label="No longer for sale"
            name={`${name} is no longer for sale`}
            onPress={() => void mark({ forSale: null })}
          />
        ) : null}
        {tradeBinder && !forTrade ? null : (
          <Button
            label={forTrade ? "Not for trade" : "For trade"}
            name={forTrade ? `${name} is not for trade` : `${name} is for trade`}
            onPress={() => void mark({ forTrade: !forTrade })}
          />
        )}
      </Row>
      {form === "lent" ? (
        <>
          <Field label="Lent to (optional)" value={who} onChange={setWho} />
          <Row>
            <Button
              label="Record as lent"
              kind="primary"
              onPress={() => void mark({ lent: { to: shortText(who) } })}
            />
          </Row>
        </>
      ) : null}
      {form === "sale" ? (
        <>
          <Field label="Asking price in euros (optional)" value={price} onChange={setPrice} />
          <Field label="Where it is for sale (optional)" value={where} onChange={setWhere} />
          <Row>
            <Button label="Save the listing" kind="primary" onPress={putForSale} />
          </Row>
        </>
      ) : null}
      <ErrorText>{error}</ErrorText>
    </>
  );
}
