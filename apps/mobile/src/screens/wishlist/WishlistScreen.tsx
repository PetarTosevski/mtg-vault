import { isVaultError, priceSourceFor, shownPrice, wishedPrinting } from "@mtg/core";
import type { CardPrintings, Vault, WishState } from "@mtg/core";
import { Condition, MAX_WISH_COUNT, WishPriority, WishRule } from "@mtg/protocol";
import type { WishDetails, WishTarget } from "@mtg/protocol";
import { useState } from "react";
import { StyleSheet, View } from "react-native";
import { formatMoney } from "../../money.ts";
import { deviceRegion } from "../../region";
import { ScreenHeader } from "../../shell/ScreenHeader.tsx";
import { colors } from "../../theme.ts";
import { useCardPrintings } from "../../use-printings.ts";
import { useVault } from "../../vault-context.tsx";
import { CardSearch } from "../CardSearch.tsx";
import { CardRow } from "../decks/CardRow.tsx";
import { Button, ErrorText, Muted, Row } from "../places/ui.tsx";

const RULES: Readonly<Record<WishRule, string>> = {
  any: "Any printing",
  cheapest: "Cheapest",
  original: "Original",
  recognisable: "Most recognisable",
};
const PRIORITIES: Readonly<Record<WishPriority, string>> = {
  high: "High",
  normal: "Normal",
  low: "Low",
};

/** Cards the user wants (tracer W1, decisions mtg-i1y.42, .88), the most wanted first. */
export function WishlistScreen() {
  const { vault, run } = useVault();
  const wishes = vault.wishes();
  const cards = useCardPrintings(wishes.map((wish) => wish.oracleId));
  const [error, setError] = useState<string | null>(null);

  async function attempt(work: (v: Vault) => Promise<unknown>) {
    setError(null);
    try {
      await run(work);
    } catch (e) {
      if (isVaultError(e)) setError(e.message);
      else throw e;
    }
  }

  return (
    <>
      <ScreenHeader title="Wishlist" back={{ href: "/", name: "Back to the vault" }} />
      <CardSearch
        label="Search cards to wish for"
        into={{
          name: "the wishlist",
          // Chosen from a card's printings, it is that printing that is wanted.
          pick: ({ id }, named) =>
            void attempt((v) =>
              v.addWish({
                printingId: id,
                ...(named ? { target: { kind: "printing", printingId: id } } : {}),
              }),
            ),
        }}
      />
      <ErrorText>{error}</ErrorText>
      {wishes.length === 0 ? (
        <Muted>Nothing yet. A list deck can also add the cards you don't own.</Muted>
      ) : null}
      {wishes.map((wish) => (
        <WishRow key={wish.id} wish={wish} card={cards?.get(wish.oracleId)} attempt={attempt} />
      ))}
    </>
  );
}

function WishRow(props: {
  wish: WishState;
  card: CardPrintings | undefined;
  attempt: (work: (v: Vault) => Promise<unknown>) => Promise<void>;
}) {
  const { wish, card, attempt } = props;
  const { vault } = useVault();
  const [editing, setEditing] = useState(false);
  const [source] = useState(() => priceSourceFor(deviceRegion()));
  const name = card?.usual?.name ?? "…";
  const printing = card && wishedPrinting(wish.target, card, source);
  // "Any printing" has no one price: the picture shown for it is only one of many.
  const any = wish.target.kind === "rule" && wish.target.rule === "any";
  const price = printing && !any ? shownPrice(printing, source) : undefined;
  const decks = vault.decks().filter((deck) => wish.decks.includes(deck.id));

  const picks =
    wish.target.kind === "printing"
      ? "This printing"
      : printing || wish.target.rule !== "cheapest"
        ? RULES[wish.target.rule]
        : "Cheapest: no price known yet";
  const shownSet =
    printing && !any ? `${printing.set.toUpperCase()} #${printing.collectorNumber}` : null;
  const detail = [
    picks,
    shownSet,
    price ? formatMoney(price) : null,
    wish.minCondition ? `${wish.minCondition} or better` : null,
    wish.priority === "normal" ? null : `${PRIORITIES[wish.priority]} priority`,
  ]
    .filter((part) => part !== null)
    .join(" · ");

  return (
    <View role="group" aria-label={`Wish for ${name}`} style={styles.wish}>
      <CardRow id={(printing ?? card?.usual)?.id} name={name} count={wish.count} detail={detail}>
        {decks.length > 0 ? (
          <Muted>{`For ${decks.map((deck) => deck.name).join(", ")}`}</Muted>
        ) : null}
        <Button
          label={editing ? "Done" : "Change"}
          name={`${editing ? "Done changing" : "Change"} the wish for ${name}`}
          expanded={editing}
          onPress={() => setEditing(!editing)}
        />
      </CardRow>
      {editing ? (
        <WishForm
          wish={wish}
          name={name}
          card={card}
          onChange={(details) => void attempt((v) => v.changeWish(wish.id, details))}
          onRemove={() => void attempt((v) => v.removeWish(wish.id))}
        />
      ) : null}
    </View>
  );
}

/** Everything about a wish that can change; each press is saved at once. */
function WishForm(props: {
  wish: WishState;
  name: string;
  card: CardPrintings | undefined;
  onChange: (details: Partial<WishDetails>) => void;
  onRemove: () => void;
}) {
  const { wish, name, card, onChange } = props;
  const same = (target: WishTarget) => JSON.stringify(target) === JSON.stringify(wish.target);
  const setTarget = (target: WishTarget) => onChange({ target });
  return (
    <View style={styles.form}>
      <Muted>How many</Muted>
      <Row>
        <Button
          label="−"
          name={`One fewer ${name}`}
          disabled={wish.count === 1}
          onPress={() => onChange({ count: wish.count - 1 })}
        />
        <Muted>{String(wish.count)}</Muted>
        <Button
          label="+"
          name={`One more ${name}`}
          disabled={wish.count === MAX_WISH_COUNT}
          onPress={() => onChange({ count: wish.count + 1 })}
        />
      </Row>
      <Muted>Which printing</Muted>
      <Row>
        {WishRule.options.map((rule) => (
          <Button
            key={rule}
            label={RULES[rule]}
            selected={same({ kind: "rule", rule })}
            onPress={() => setTarget({ kind: "rule", rule })}
          />
        ))}
      </Row>
      <Row>
        {(card?.all ?? []).map(({ id, set, collectorNumber }) => (
          <Button
            key={id}
            label={`${set.toUpperCase()} #${collectorNumber}`}
            name={`Only the ${set.toUpperCase()} #${collectorNumber} printing`}
            selected={same({ kind: "printing", printingId: id })}
            onPress={() => setTarget({ kind: "printing", printingId: id })}
          />
        ))}
      </Row>
      <Muted>Worst condition that will do</Muted>
      <Row>
        <Button
          label="Any"
          name="Any condition will do"
          selected={wish.minCondition === null}
          onPress={() => onChange({ minCondition: null })}
        />
        {/* The worst grade as a minimum would be any condition again. */}
        {Condition.options.slice(0, -1).map((condition) => (
          <Button
            key={condition}
            label={condition}
            name={`${condition} or better`}
            selected={wish.minCondition === condition}
            onPress={() => onChange({ minCondition: condition })}
          />
        ))}
      </Row>
      <Muted>Priority</Muted>
      <Row>
        {WishPriority.options.map((priority) => (
          <Button
            key={priority}
            label={PRIORITIES[priority]}
            name={`${PRIORITIES[priority]} priority`}
            selected={wish.priority === priority}
            onPress={() => onChange({ priority })}
          />
        ))}
      </Row>
      <Row>
        <Button
          label="Take off the wishlist"
          name={`Take ${name} off the wishlist`}
          onPress={props.onRemove}
        />
      </Row>
    </View>
  );
}

const styles = StyleSheet.create({
  wish: {
    gap: 10,
    padding: 10,
    borderRadius: 14,
    borderWidth: 1,
    borderColor: colors.border,
    backgroundColor: colors.surface,
  },
  form: { gap: 8 },
});
