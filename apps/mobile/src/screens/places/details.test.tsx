import { describe, expect, it, jest } from "@jest/globals";
import type { VaultDeps } from "@mtg/core";
import {
  FixtureCatalog,
  InMemoryEventStore,
  ManualClock,
  SequentialIds,
  fixturePrintings,
} from "@mtg/core/fakes";
import { VaultEvent } from "@mtg/protocol";
import { render, screen, userEvent } from "@testing-library/react-native";
import { Text } from "react-native";
import { SafeAreaProvider } from "react-native-safe-area-context";
import { AccountContext } from "../../account-context.tsx";
import { VaultProvider } from "../../vault-context.tsx";
import { VaultScreen } from "../VaultScreen.tsx";

const [sol, boltLea, , boltM10] = fixturePrintings as [
  (typeof fixturePrintings)[number],
  (typeof fixturePrintings)[number],
  (typeof fixturePrintings)[number],
  (typeof fixturePrintings)[number],
];

async function renderScreen() {
  const store = new InMemoryEventStore();
  const deps: VaultDeps = {
    store,
    catalog: new FixtureCatalog(fixturePrintings),
    clock: new ManualClock(),
    ids: new SequentialIds(),
  };
  await render(
    <SafeAreaProvider
      initialMetrics={{
        frame: { x: 0, y: 0, width: 390, height: 844 },
        insets: { top: 0, left: 0, right: 0, bottom: 0 },
      }}
    >
      <AccountContext
        value={{
          pendingChanges: () => Promise.resolve(0),
          signOut: jest.fn(() => Promise.resolve()),
        }}
      >
        <VaultProvider
          services={Promise.resolve({
            deps,
            onExternalChange: () => () => undefined,
            onRefused: () => () => undefined,
            catalogStatus: {
              current: () => ({ state: "ready", version: "fixture" }) as const,
              onChange: () => () => undefined,
            },
            device: { pendingChanges: () => Promise.resolve(0), erase: () => Promise.resolve() },
            close: () => {},
          })}
          loading={<Text>Loading</Text>}
          failed={<Text>Could not open</Text>}
        >
          <VaultScreen />
        </VaultProvider>
      </AccountContext>
    </SafeAreaProvider>,
  );
  return store;
}

const events = async (store: InMemoryEventStore) =>
  (await store.readAll()).map((event) => VaultEvent.parse(event));

async function addCard(user: ReturnType<typeof userEvent.setup>, query: string, button: string) {
  const search = await screen.findByLabelText("Search cards");
  await user.clear(search);
  await user.type(search, query);
  await user.press(await screen.findByRole("button", { name: button }));
}

describe("what new cards are added as (tracer C1)", () => {
  it("shows the session's defaults above the search, and one tap on Add uses them", async () => {
    const user = userEvent.setup();
    const store = await renderScreen();
    expect(await screen.findByText("New cards: Non-foil · NM · English")).toBeOnTheScreen();

    await user.press(screen.getByRole("button", { name: "Change what new cards are" }));
    await user.press(screen.getByRole("button", { name: "New cards: Foil" }));
    await user.press(screen.getByRole("button", { name: "New cards: LP" }));
    await user.press(screen.getByRole("button", { name: "New cards: Japanese" }));
    expect(screen.getByRole("button", { name: "New cards: Foil" })).toBeSelected();
    await user.press(screen.getByRole("button", { name: "Done choosing what new cards are" }));
    expect(screen.getByText("New cards: Foil · LP · Japanese")).toBeOnTheScreen();

    await addCard(user, "Sol Ring", "Add Sol Ring (CMM) to Unfiled");
    await screen.findByLabelText("Unfiled: 1 card");
    await addCard(user, "Sol Ring", "Add Sol Ring (CMM) to Unfiled");
    await screen.findByLabelText("Unfiled: 2 cards");

    const added = (await events(store)).filter((event) => event.type === "copy.added");
    expect(added.map((event) => event.attributes)).toEqual([
      { finish: "foil", condition: "LP", language: "ja" },
      { finish: "foil", condition: "LP", language: "ja" },
    ]);
  });
});

describe("editing a copy's details (tracer C1)", () => {
  it("edits every detail from the card's panel as one new event, and shows them", async () => {
    const user = userEvent.setup();
    const store = await renderScreen();
    await addCard(user, "Sol Ring", "Add Sol Ring (CMM) to Unfiled");
    await user.press(await screen.findByRole("button", { name: "Open Sol Ring in Unfiled" }));
    expect(await screen.findByText("CMM #410 · 2023 · Non-foil · NM · English")).toBeOnTheScreen();

    await user.press(screen.getByRole("button", { name: "Edit details of Sol Ring" }));
    await user.press(screen.getByRole("button", { name: "Finish: Etched" }));
    await user.press(screen.getByRole("button", { name: "Condition: MP" }));
    await user.press(screen.getByRole("button", { name: "Language: German" }));
    await user.type(screen.getByLabelText("Purchase price in euros"), "12,5");
    await user.type(screen.getByLabelText("Purchase date"), "2026-12-01");
    await user.press(screen.getByRole("button", { name: "Signed" }));
    await user.press(screen.getByRole("button", { name: "Misprint" }));
    await user.press(screen.getByRole("button", { name: "Grading: PSA" }));
    await user.type(screen.getByLabelText("Grade"), "9.5");
    await user.type(screen.getByLabelText("Note"), "From the prerelease");
    await user.press(screen.getByRole("button", { name: "Save details of Sol Ring" }));

    expect(await screen.findByText("CMM #410 · 2023 · Etched · MP · German")).toBeOnTheScreen();
    expect(screen.getByText("Bought for €12.50 on 2026-12-01")).toBeOnTheScreen();
    expect(screen.getByText("Signed · Misprint · Graded PSA 9.5")).toBeOnTheScreen();
    expect(screen.getByText("Note: From the prerelease")).toBeOnTheScreen();
    const all = await events(store);
    expect(all).toHaveLength(2);
    expect(all[1]).toMatchObject({
      type: "copy.edited",
      changes: {
        finish: "etched",
        condition: "MP",
        language: "de",
        purchasePrice: { amount: 1250, currency: "EUR" },
        purchaseDate: "2026-12-01",
        signed: true,
        misprint: true,
        grading: { company: "PSA", grade: 9.5 },
        note: "From the prerelease",
      },
    });
    expect(all[1]?.type === "copy.edited" && Object.keys(all[1].changes)).not.toContain("altered");

    // Clearing the note and the grading is another edit; the rest stays.
    await user.press(screen.getByRole("button", { name: "Edit details of Sol Ring" }));
    expect(screen.getByLabelText("Purchase price in euros")).toHaveDisplayValue("€12.50");
    await user.clear(screen.getByLabelText("Note"));
    await user.press(screen.getByRole("button", { name: "Grading: Not graded" }));
    await user.press(screen.getByRole("button", { name: "Save details of Sol Ring" }));
    expect(await screen.findByText("Signed · Misprint")).toBeOnTheScreen();
    expect(screen.queryByText(/^Note:/)).toBeNull();
    expect((await events(store)).at(-1)).toMatchObject({
      type: "copy.edited",
      changes: { grading: null, note: null },
    });
    // Two dozen presses: over the usual 5 s when the machine is busy.
  }, 30_000);

  it("refuses a price, date or grade it cannot read, and writes nothing", async () => {
    const user = userEvent.setup();
    const store = await renderScreen();
    await addCard(user, "Sol Ring", "Add Sol Ring (CMM) to Unfiled");
    await user.press(await screen.findByRole("button", { name: "Open Sol Ring in Unfiled" }));
    await user.press(await screen.findByRole("button", { name: "Edit details of Sol Ring" }));
    const save = () => user.press(screen.getByRole("button", { name: "Save details of Sol Ring" }));

    await user.type(screen.getByLabelText("Purchase price in euros"), "twelve");
    await save();
    expect(await screen.findByRole("alert")).toHaveTextContent(/price in euros/);
    await user.clear(screen.getByLabelText("Purchase price in euros"));

    await user.type(screen.getByLabelText("Purchase date"), "1.12.2026");
    await save();
    expect(await screen.findByRole("alert")).toHaveTextContent(/year-month-day/);
    await user.clear(screen.getByLabelText("Purchase date"));

    await user.press(screen.getByRole("button", { name: "Grading: BGS" }));
    await user.type(screen.getByLabelText("Grade"), "9.3");
    await save();
    expect(await screen.findByRole("alert")).toHaveTextContent(/steps of 0.5/);

    await user.press(screen.getByRole("button", { name: "Cancel editing details" }));
    expect(
      await screen.findByRole("button", { name: "Edit details of Sol Ring" }),
    ).toBeOnTheScreen();
    expect(await events(store)).toHaveLength(1);
  });

  it("changes the printing to another printing of the same card", async () => {
    const user = userEvent.setup();
    const store = await renderScreen();
    await addCard(user, "Lightning Bolt", "Add Lightning Bolt (LEA) to Unfiled");
    await user.press(await screen.findByRole("button", { name: "Open Lightning Bolt in Unfiled" }));
    await user.press(screen.getByRole("button", { name: "Edit details of Lightning Bolt" }));
    await user.press(await screen.findByRole("button", { name: "Change printing" }));
    expect(screen.getByRole("button", { name: "Printing: LEA #161 · 1993" })).toBeSelected();
    await user.press(screen.getByRole("button", { name: "Printing: M10 #146 · 2009" }));
    await user.press(screen.getByRole("button", { name: "Save details of Lightning Bolt" }));

    expect(await screen.findByText("M10 #146 · 2009 · Non-foil · NM · English")).toBeOnTheScreen();
    expect((await events(store)).at(-1)).toMatchObject({
      type: "copy.edited",
      changes: { printingId: boltM10.id },
    });
    expect(boltLea.oracleId).toBe(boltM10.oracleId);
  });

  it("offers no other printing for a card with one printing", async () => {
    const user = userEvent.setup();
    await renderScreen();
    await addCard(user, "Sol Ring", `Add Sol Ring (${sol.set.toUpperCase()}) to Unfiled`);
    await user.press(await screen.findByRole("button", { name: "Open Sol Ring in Unfiled" }));
    await user.press(screen.getByRole("button", { name: "Edit details of Sol Ring" }));
    expect(await screen.findByText("CMM #410 · 2023")).toBeOnTheScreen();
    expect(screen.queryByRole("button", { name: "Change printing" })).toBeNull();
  });
});
