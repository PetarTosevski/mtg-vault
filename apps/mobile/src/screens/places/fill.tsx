import { BULK_LINE, copyPrice, filedCard, planFill, schemeCards } from "@mtg/core";
import type {
  BinderState,
  BoxState,
  CopyDestination,
  CopyState,
  FillPlan,
  StayReason,
  Vault,
  WaitingCopy,
} from "@mtg/core";
import type { PlaceScheme } from "@mtg/protocol";
import { useState } from "react";
import { formatMoney } from "../../money.ts";
import { useSession } from "../../shell/session.tsx";
import { useCardRules } from "../../use-card-rules.ts";
import { useCardTexts, usePrintings } from "../../use-printings.ts";
import { usePriceSource } from "../../use-worth.ts";
import { useVault } from "../../vault-context.tsx";
import type { Removed } from "./LeavePanel.tsx";
import { Button, Muted, Row } from "./ui.tsx";

/** The cards in Unfiled with what filing asks about them; null while the card list is being read. */
export function useWaiting(): readonly WaitingCopy[] | null {
  const { vault } = useVault();
  const source = usePriceSource();
  const copies = vault.copiesAt({ kind: "unfiled" });
  const ids = copies.map((copy) => copy.printingId);
  const printings = usePrintings(ids);
  const rules = useCardRules(ids);
  const texts = useCardTexts(ids);
  if (!printings || !rules || !texts) return null;
  return copies.map((copy) => {
    const id = copy.printingId;
    const printing = printings.get(id);
    const { finish } = copy.attributes;
    return {
      copy,
      card: filedCard(printing, rules.get(id), texts.get(id), finish),
      price: printing && copyPrice(printing, source, finish),
    };
  });
}

/** A binder or a box as filling it needs to know it. */
export type Fillable =
  | { readonly kind: "binder"; readonly place: BinderState }
  | { readonly kind: "box"; readonly place: BoxState };

/** Moves the waiting cards a place's scheme is for into it; null when there was none to move. */
export async function fill(
  vault: Vault,
  { kind, place }: Fillable,
  waiting: readonly WaitingCopy[],
): Promise<Removed | null> {
  const { scheme } = place;
  if (!scheme) return null;
  const plan = planFill(waiting, { kind, scheme, sections: kind === "box" ? place.sections : [] });
  const placed = await vault.fillPlace(
    plan.moving.map(({ copy, section }) => ({
      copyId: copy.id,
      to:
        kind === "box"
          ? { kind, boxId: place.id, sectionId: section?.id ?? null }
          : { kind, binderId: place.id },
    })),
  );
  return placed.length === 0 ? null : filled(placed, scheme, place.name, plan, waiting);
}

function filled(
  placed: readonly CopyDestination[],
  scheme: PlaceScheme,
  name: string,
  plan: FillPlan<unknown>,
  waiting: readonly WaitingCopy[],
): Removed {
  const moved = `${schemeCards(scheme, placed.length)} moved to ${name}.`;
  const stayed = describeStaying(plan, waiting);
  return {
    key: `fill:${placed[0]?.copyId}:${placed.length}`,
    text: stayed ? `${moved} ${stayed}` : moved,
    undo: (vault) => vault.undoFill(placed),
  };
}

const REASONS: Readonly<Record<StayReason, (line: string) => string>> = {
  "no-price": () => "without a known price",
  price: (line) => `worth ${line} or more`,
  section: () => "with no section for them here",
  "set-apart": () => "for sale or trade, signed, altered, misprinted or graded",
  lent: () => "lent out",
  unknown: () => "not in this device's card list",
};

/** "3 stay in Unfiled: 2 without a known price, 1 worth €5.00 or more."; null when none does. */
export function describeStaying(
  { staying }: FillPlan<unknown>,
  waiting: readonly WaitingCopy[],
): string | null {
  const count = [...staying.values()].reduce((sum, copies) => sum + copies.length, 0);
  if (count === 0) return null;
  const priced = waiting.find(({ price }) => price)?.price;
  const line = formatMoney({ amount: BULK_LINE, currency: priced?.currency ?? "EUR" });
  const why = (Object.keys(REASONS) as StayReason[]).flatMap((reason) => {
    const copies: readonly CopyState[] = staying.get(reason) ?? [];
    return copies.length > 0 ? [`${copies.length} ${REASONS[reason](line)}`] : [];
  });
  return `${count} ${count === 1 ? "stays" : "stay"} in Unfiled: ${why.join(", ")}.`;
}

/**
 * One press moves every waiting card a place's scheme is for into it (tracer
 * B1, decision mtg-i1y.125). Cards are only ever taken from Unfiled. Says how
 * many go and how many stay and why; the notice afterwards offers Undo.
 */
export function FillPlace(props: Fillable) {
  const { kind, place } = props;
  const { run } = useVault();
  const { setRemoved } = useSession();
  const waiting = useWaiting();
  const [moving, setMoving] = useState(false);
  if (!place.scheme || !waiting) return null;
  const sections = kind === "box" ? place.sections : [];
  const plan = planFill(waiting, { kind, scheme: place.scheme, sections });
  const stays = [...plan.staying.keys()].some((why) => why !== "unknown" || plan.moving.length > 0);
  const stayed = stays ? describeStaying(plan, waiting) : null;

  const label = `Move ${schemeCards(place.scheme, plan.moving.length)} here`;

  async function move(cards: readonly WaitingCopy[]) {
    setMoving(true);
    try {
      const done = await run((vault) => fill(vault, props, cards));
      if (done) setRemoved(done);
    } finally {
      setMoving(false);
    }
  }

  return (
    <>
      {plan.moving.length > 0 ? (
        <Row>
          <Button
            label={label}
            name={`${label}: from Unfiled to ${place.name}`}
            kind="primary"
            disabled={moving}
            onPress={() => void move(waiting)}
          />
        </Row>
      ) : null}
      {stayed ? <Muted>{stayed}</Muted> : null}
    </>
  );
}
