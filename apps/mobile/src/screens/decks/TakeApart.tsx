import { ALL_BACK, comparePlaces, isVaultError } from "@mtg/core";
import type { Answer, CopyState, DeckState, Return, Vault } from "@mtg/core";
import type { PrintingId } from "@mtg/protocol";
import { useState } from "react";
import { StyleSheet, Text, View } from "react-native";
import { stacksOf } from "../../stacks.ts";
import { colors, fonts } from "../../theme.ts";
import { useVault } from "../../vault-context.tsx";
import { describeLocation } from "../places/describe.ts";
import { Button, ErrorText, Heading, Muted, Row } from "../places/ui.tsx";
import { CardRow } from "./CardRow.tsx";

const cards = (count: number) => `${count} ${count === 1 ? "card" : "cards"}`;
const proxiesOf = (deck: DeckState) => deck.proxies.reduce((sum, { count }) => sum + count, 0);

/**
 * The end of a deck (tracer 8e, decision mtg-i1y.84): "Take apart" sends its
 * cards back and keeps it as a list; "Delete deck" sends them back too, then
 * deletes it, after a warning unless it is empty.
 */
export function EndDeck(props: {
  deck: DeckState;
  nameOf: (id: PrintingId) => string;
  onDeleted: () => void;
}) {
  const { deck } = props;
  const { vault, run } = useVault();
  const [ending, setEnding] = useState<"apart" | "delete" | null>(null);
  const [error, setError] = useState<string | null>(null);
  const held = vault.copiesInDeck(deck.id).length + proxiesOf(deck);

  async function attempt(work: (v: Vault) => Promise<void>, done: () => void) {
    setError(null);
    try {
      await run(work);
      done();
    } catch (e) {
      if (isVaultError(e)) setError(e.message);
      else throw e;
    }
  }
  const deleteEmpty = () => void attempt((v) => v.deleteDeck(deck.id), props.onDeleted);

  if (ending) {
    return (
      <TakeApart
        deck={deck}
        deleting={ending === "delete"}
        nameOf={props.nameOf}
        error={error}
        onCancel={() => {
          setError(null);
          setEnding(null);
        }}
        onConfirm={(returns) => {
          const destinations = returns.map(({ copy, to }) => ({ copyId: copy.id, to }));
          if (ending === "delete")
            void attempt((v) => v.deleteDeck(deck.id, destinations), props.onDeleted);
          else
            void attempt(
              (v) => v.takeApart(deck.id, destinations),
              () => setEnding(null),
            );
        }}
      />
    );
  }
  return (
    <>
      <Row>
        {held > 0 ? (
          <Button
            label="Take apart"
            name={`Take ${deck.name} apart`}
            onPress={() => setEnding("apart")}
          />
        ) : null}
        <Button
          label="Delete deck"
          name={`Delete deck ${deck.name}`}
          onPress={() =>
            held === 0 && deck.lines.length === 0 ? deleteEmpty() : setEnding("delete")
          }
        />
      </Row>
      <ErrorText>{error}</ErrorText>
    </>
  );
}

/** Where every card goes, to check and change before anything moves. */
function TakeApart(props: {
  deck: DeckState;
  deleting: boolean;
  nameOf: (id: PrintingId) => string;
  error: string | null;
  onCancel: () => void;
  onConfirm: (returns: readonly Return[]) => void;
}) {
  const { deck, deleting, nameOf } = props;
  const { vault } = useVault();
  const [all, setAll] = useState<"back" | "unfiled">("back");
  const [answers, setAnswers] = useState(ALL_BACK.answers);
  const returns = vault.planTakeApart(
    deck.id,
    all === "back" ? { all, answers } : { all: "unfiled" },
  );
  const settled = returns.filter((r) => !r.question);
  const asked = (kind: "pocket-taken" | "other-deck") =>
    returns.filter((r) => r.question?.kind === kind);
  const listed = deck.lines.reduce((sum, line) => sum + line.count, 0);

  const answer = (copies: readonly CopyState[], given: Answer) =>
    setAnswers(new Map([...answers, ...copies.map((copy) => [copy.id, given] as const)]));

  return (
    <View
      role="group"
      aria-label={deleting ? `Delete ${deck.name}` : `Take ${deck.name} apart`}
      style={[styles.panel, deleting && styles.warning]}
    >
      <Heading>{deleting ? `Delete ${deck.name}?` : `Take ${deck.name} apart`}</Heading>
      {deleting ? (
        <Text role="alert" style={styles.alert}>
          {[
            "A deleted deck can't be brought back.",
            listed > 0 ? `Its list of ${cards(listed)} is lost.` : null,
            returns.length > 0
              ? `Its ${cards(returns.length)} stay in your collection and go where you see below.`
              : null,
          ]
            .filter((line) => line !== null)
            .join(" ")}
        </Text>
      ) : (
        <Muted>
          {deck.deckKind === "built"
            ? "The deck stays as a list of these cards, so you can build it again."
            : "The deck keeps its list, so you can build it again."}
        </Muted>
      )}
      {proxiesOf(deck) > 0 ? (
        <Muted>Its proxies are taken out: they are not cards of your collection.</Muted>
      ) : null}
      {returns.length > 0 ? (
        <Row>
          <Muted>All cards</Muted>
          <Button
            label="Back where they came from"
            selected={all === "back"}
            onPress={() => setAll("back")}
          />
          <Button
            label="To Unfiled"
            selected={all === "unfiled"}
            onPress={() => setAll("unfiled")}
          />
        </Row>
      ) : null}
      <Questions
        title="Their old pocket has another card now"
        offer="the next free pocket"
        returns={asked("pocket-taken")}
        nameOf={nameOf}
        onAnswer={answer}
      />
      <Questions
        title="They came from another deck"
        offer="beside that deck"
        returns={asked("other-deck")}
        nameOf={nameOf}
        onAnswer={answer}
      />
      {all === "back"
        ? stacked([...settled].sort((a, b) => comparePlaces(a.to, b.to))).map(
            ({ key, first, count, to }) => (
              <CardRow
                key={key}
                id={first.printingId}
                name={nameOf(first.printingId)}
                count={count}
                detail={`To ${describeLocation(vault, to)}`}
              >
                <></>
              </CardRow>
            ),
          )
        : null}
      <ErrorText>{props.error}</ErrorText>
      <Row>
        <Button
          label={deleting ? "Delete the deck" : "Take it apart"}
          kind={deleting ? "danger" : "primary"}
          onPress={() => props.onConfirm(returns)}
        />
        <Button label="Keep the deck" onPress={props.onCancel} />
      </Row>
    </View>
  );
}

/** Cards that cannot simply go back: each is asked about, or all at once. */
function Questions(props: {
  title: string;
  offer: string;
  returns: readonly Return[];
  nameOf: (id: PrintingId) => string;
  onAnswer: (copies: readonly CopyState[], answer: Answer) => void;
}) {
  const { title, offer, returns, nameOf, onAnswer } = props;
  const { vault } = useVault();
  if (returns.length === 0) return null;
  const all = returns.map(({ copy }) => copy);
  return (
    <View role="group" aria-label={title} style={styles.questions}>
      <Text style={styles.title}>{`${title} · ${returns.length}`}</Text>
      {returns.length > 1 ? (
        <Row>
          <Button label={`All ${offer}`} onPress={() => onAnswer(all, "offered")} />
          <Button
            label="All to Unfiled"
            name={`All to Unfiled: ${title}`}
            onPress={() => onAnswer(all, "unfiled")}
          />
        </Row>
      ) : null}
      {stacked(returns).map(({ key, first, count, copies, to, question }) => {
        if (!question) return null;
        const name = nameOf(first.printingId);
        const offered = describeLocation(vault, question.offered);
        return (
          <View key={key} style={styles.question}>
            <CardRow
              id={first.printingId}
              name={name}
              count={count}
              detail={`From ${describeLocation(vault, question.cameFrom)}`}
            >
              <></>
            </CardRow>
            <Row>
              <Button
                label={offered}
                name={`${name} to ${offered}`}
                selected={to.kind !== "unfiled"}
                onPress={() => onAnswer(copies, "offered")}
              />
              <Button
                label="Unfiled"
                name={`${name} to Unfiled`}
                selected={to.kind === "unfiled"}
                onPress={() => onAnswer(copies, "unfiled")}
              />
            </Row>
          </View>
        );
      })}
    </View>
  );
}

/** Alike copies with the same destination and question share a row. */
function stacked(returns: readonly Return[]) {
  const planOf = new Map(returns.map((plan) => [plan.copy.id, plan]));
  return stacksOf(
    returns.map(({ copy }) => copy),
    (copy) => {
      const plan = planOf.get(copy.id);
      return JSON.stringify([plan?.to, plan?.question]);
    },
  ).flatMap((stack) => {
    const plan = planOf.get(stack.first.id);
    return plan ? [{ ...stack, to: plan.to, question: plan.question }] : [];
  });
}

const styles = StyleSheet.create({
  panel: { gap: 10, padding: 12, borderRadius: 12, borderWidth: 1, borderColor: colors.border },
  warning: { borderColor: colors.danger },
  alert: { fontFamily: fonts.body, fontSize: 14, color: colors.text },
  questions: { gap: 8 },
  question: { gap: 6 },
  title: { fontFamily: fonts.bodySemibold, fontSize: 13, color: colors.text },
});
