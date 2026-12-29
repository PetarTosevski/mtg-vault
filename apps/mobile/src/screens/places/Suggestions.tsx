import { aboveBulkLine, copyPrice, placesFor, schemeName, sectionFor } from "@mtg/core";
import type { CopyState, FiledCard } from "@mtg/core";
import type { BoxId, Location } from "@mtg/protocol";
import { useCardRules } from "../../use-card-rules.ts";
import { useCardTexts, usePrintings } from "../../use-printings.ts";
import { useLandGroups } from "../../use-land-group.ts";
import { bulkWarning, usePriceSource } from "../../use-worth.ts";
import { useVault } from "../../vault-context.tsx";
import { sectionedByKind } from "./PlaceView.tsx";
import { Button, Muted, Row } from "./ui.tsx";

/**
 * Where a card waiting to be filed could go (tracer F2, decisions mtg-i1y.36,
 * .54, .103): the binders and boxes whose scheme fits it, best first. Nothing
 * moves unless the user presses one. A binder takes it in its next pocket; a
 * box with sections in the section named for its colour, and when it has none
 * the user picks the section (where there is no way to pick one, right after
 * adding, such a box is left out).
 */
export function Suggestions(props: {
  copy: CopyState;
  name: string;
  /** What stands above the places: "Suggested". */
  title?: string;
  moveTo: (to: Location) => void;
  onPickSection?: (boxId: BoxId) => void;
}) {
  const { copy, name, moveTo, onPickSection } = props;
  const { vault } = useVault();
  const ids = [copy.printingId];
  const printing = usePrintings(ids)?.get(copy.printingId);
  const text = useCardTexts(ids)?.get(copy.printingId);
  const rules = useCardRules(ids)?.get(copy.printingId);
  const landGroups = useLandGroups(ids);
  const source = usePriceSource();
  if (copy.location.kind !== "unfiled" && copy.location.kind !== "from-trade") return null;
  if (!printing || !text || !rules) return null;

  const card: FiledCard = {
    colours: text.colours,
    typeLine: rules.typeLine,
    rarity: printing.rarity,
    foil: copy.attributes.finish !== "nonfoil",
  };
  const binders = vault.binders();
  const boxes = vault.boxes();
  const needsPick = (boxId: BoxId) => {
    const box = boxes.find((b) => b.id === boxId);
    return box !== undefined && box.sections.length > 0 && !sectionFor(card, box);
  };
  const places = placesFor(card, { binders, boxes }).filter(
    (place) => onPickSection !== undefined || place.kind !== "box" || !needsPick(place.boxId),
  );
  if (places.length === 0) return null;
  // A box is suggested for a card worth more than the bulk line: say so first (tracer V2).
  const price = copyPrice(printing, source, copy.attributes.finish);
  const warn = aboveBulkLine(price) && places.some((place) => place.kind === "box");

  return (
    <>
      <Muted>{props.title ?? "Suggested"}</Muted>
      {warn && price ? <Muted>{bulkWarning(price)}</Muted> : null}
      <Row>
        {places.map((place) => {
          if (place.kind === "binder") {
            const binder = binders.find((b) => b.id === place.binderId);
            if (!binder?.scheme) return null;
            return (
              <Button
                key={binder.id}
                label={binder.name}
                kind="primary"
                name={`Move ${name} to ${binder.name}, for ${schemeName(binder.scheme)}`}
                onPress={() => moveTo(vault.nextPocket(binder.id))}
              />
            );
          }
          const box = boxes.find((b) => b.id === place.boxId);
          if (!box?.scheme) return null;
          const section = sectionFor(card, box);
          // A lands box files a land under its kind (tracer F4).
          const kind = sectionedByKind(box) ? landGroups.get(copy.printingId) : undefined;
          const part = section?.name ?? kind;
          const into = part ? `${box.name}, ${part}` : box.name;
          const pick = needsPick(box.id);
          return (
            <Button
              key={box.id}
              label={into}
              kind="primary"
              name={
                pick
                  ? `Choose a section of ${box.name}, for ${schemeName(box.scheme)}`
                  : `Move ${name} to ${into}, for ${schemeName(box.scheme)}`
              }
              onPress={() =>
                pick
                  ? onPickSection?.(box.id)
                  : moveTo({ kind: "box", boxId: box.id, sectionId: section?.id ?? null })
              }
            />
          );
        })}
      </Row>
    </>
  );
}
