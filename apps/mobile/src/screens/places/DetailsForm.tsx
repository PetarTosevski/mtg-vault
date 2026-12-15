import { isVaultError } from "@mtg/core";
import type { CopyState } from "@mtg/core";
import { Grade, PurchaseDate } from "@mtg/protocol";
import type {
  CardPrinting,
  CopyAttributes,
  Grading,
  GradingCompany,
  PrintingId,
} from "@mtg/protocol";
import { useEffect, useState } from "react";
import { formatMoney, parseEuros } from "../../money.ts";
import { useVault } from "../../vault-context.tsx";
import { AttributeChoices, GRADERS } from "./copy-details.tsx";
import { Button, ErrorText, Field, Heading, Muted, Panel, Row } from "./ui.tsx";

/**
 * Every detail of one copy, edited at once (tracer C1, decisions mtg-i1y.47,
 * .82): its printing (another printing of the same card), finish, condition,
 * language, purchase price (euros) and date, flags, grading and note. Save
 * records one edit with the fields that changed; earlier events stay.
 */
export function DetailsForm(props: { copy: CopyState; name: string; onBack: () => void }) {
  const { copy, name, onBack } = props;
  const { run } = useVault();
  const { details } = copy;
  const [printingId, setPrintingId] = useState<PrintingId>(copy.printingId);
  const [attributes, setAttributes] = useState<CopyAttributes>(copy.attributes);
  const [price, setPrice] = useState(
    details.purchasePrice ? formatMoney(details.purchasePrice) : "",
  );
  const [date, setDate] = useState(details.purchaseDate ?? "");
  const [signed, setSigned] = useState(details.signed);
  const [altered, setAltered] = useState(details.altered);
  const [misprint, setMisprint] = useState(details.misprint);
  const [grader, setGrader] = useState<GradingCompany | null>(details.grading?.company ?? null);
  const [grade, setGrade] = useState(details.grading ? String(details.grading.grade) : "");
  const [note, setNote] = useState(details.note ?? "");
  const [error, setError] = useState<string | null>(null);

  async function save() {
    setError(null);
    const purchasePrice = parseEuros(price);
    if (purchasePrice === undefined)
      return setError("Type the price in euros, like 12.50, or leave it empty.");
    const purchaseDate = date.trim() === "" ? null : PurchaseDate.safeParse(date.trim()).data;
    if (purchaseDate === undefined)
      return setError("Type the date as year-month-day, like 2026-12-15, or leave it empty.");
    let grading: Grading | null = null;
    if (grader !== null) {
      const typed = grade.trim() === "" ? Number.NaN : Number(grade.trim().replace(",", "."));
      const parsed = Grade.safeParse(typed);
      if (!parsed.success) return setError("Type a grade from 1 to 10, in steps of 0.5, like 9.5.");
      grading = { company: grader, grade: parsed.data };
    }
    try {
      await run((vault) =>
        vault.editCopy(copy.id, {
          printingId,
          ...attributes,
          purchasePrice,
          purchaseDate,
          signed,
          altered,
          misprint,
          grading,
          note: note.trim() === "" ? null : note.trim(),
        }),
      );
      onBack();
    } catch (e) {
      if (isVaultError(e)) setError(e.message);
      else throw e;
    }
  }

  return (
    <Panel>
      <Heading>{`Details of ${name}`}</Heading>
      <PrintingChoice copy={copy} value={printingId} onChange={setPrintingId} />
      <AttributeChoices
        value={attributes}
        onChange={setAttributes}
        name={(group, label) => `${group}: ${label}`}
      />
      <Muted>Bought</Muted>
      <Field
        label="Purchase price in euros"
        placeholder="Price in € (12.50)"
        value={price}
        onChange={setPrice}
      />
      <Field
        label="Purchase date"
        placeholder="Date (2026-12-15)"
        value={date}
        onChange={setDate}
      />
      <Muted>Marks</Muted>
      <Row>
        <Toggle label="Signed" on={signed} set={setSigned} />
        <Toggle label="Altered" on={altered} set={setAltered} />
        <Toggle label="Misprint" on={misprint} set={setMisprint} />
      </Row>
      <Muted>Graded</Muted>
      <Row>
        <Button
          label="Not graded"
          name="Grading: Not graded"
          selected={grader === null}
          onPress={() => setGrader(null)}
        />
        {GRADERS.map(([company, label]) => (
          <Button
            key={company}
            label={label}
            name={`Grading: ${label}`}
            selected={grader === company}
            onPress={() => setGrader(company)}
          />
        ))}
      </Row>
      {grader === null ? null : (
        <Field label="Grade" placeholder="Grade, 1 to 10 (9.5)" value={grade} onChange={setGrade} />
      )}
      <Field label="Note" value={note} onChange={setNote} />
      <Row>
        <Button
          label="Save"
          name={`Save details of ${name}`}
          kind="primary"
          onPress={() => void save()}
        />
        <Button label="Cancel" name="Cancel editing details" onPress={onBack} />
      </Row>
      <ErrorText>{error}</ErrorText>
    </Panel>
  );
}

function Toggle(props: { label: string; on: boolean; set: (on: boolean) => void }) {
  return <Button label={props.label} selected={props.on} onPress={() => props.set(!props.on)} />;
}

/**
 * The copy's printing, and, on request, every printing of the same card to
 * correct it to (a printing of another card is a different card: take this
 * one out as a mistake and add that one).
 */
function PrintingChoice(props: {
  copy: CopyState;
  value: PrintingId;
  onChange: (id: PrintingId) => void;
}) {
  const { catalog } = useVault();
  const [printings, setPrintings] = useState<CardPrinting[] | null>(null);
  const [open, setOpen] = useState(false);
  const { printingId } = props.copy;

  useEffect(() => {
    let live = true;
    void (async () => {
      const current = await catalog.getPrinting(printingId);
      const all = current ? await catalog.printingsOf(current.oracleId) : [];
      if (live) setPrintings(all);
    })();
    return () => {
      live = false;
    };
  }, [catalog, printingId]);

  const chosen = printings?.find((p) => p.id === props.value);
  return (
    <>
      <Muted>Printing</Muted>
      <Row>
        <Muted>{chosen ? edition(chosen) : "…"}</Muted>
        {printings && printings.length > 1 ? (
          <Button
            label={open ? "Hide printings" : "Change printing"}
            selected={open}
            onPress={() => setOpen((shown) => !shown)}
          />
        ) : null}
      </Row>
      {open && printings ? (
        <Row>
          {printings.map((printing) => (
            <Button
              key={printing.id}
              label={edition(printing)}
              name={`Printing: ${edition(printing)}`}
              selected={printing.id === props.value}
              onPress={() => props.onChange(printing.id)}
            />
          ))}
        </Row>
      ) : null}
    </>
  );
}

/** "LEA #161 · 1993". */
export const edition = (p: CardPrinting) =>
  `${p.set.toUpperCase()} #${p.collectorNumber} · ${p.releasedAt.slice(0, 4)}`;
